import * as THREE from 'three';
import { BUILDINGS } from '../data/buildings';
import type { Resort } from '../sim/resort';
import type { PathPoint } from '../sim/slope';
import type { Point } from '../sim/terrain';
import { ringOnGround } from './slopes';
import { onGround, strip } from './strips';
import { houseModel } from './village';
import { SCALE } from './world';

const COLOR = 0xff9f1c;
const tone = new THREE.Color(COLOR);

/** Tints and rings the thing under the pointer, or the one that is selected. */
export class MarkView {
  readonly group = new THREE.Group();
  private readonly tint = new THREE.MeshBasicMaterial({ color: COLOR, transparent: true, opacity: 0.38, depthWrite: false });
  private readonly band = new THREE.MeshBasicMaterial({ ...onGround, depthTest: true });
  private shown = '';
  private own: THREE.BufferGeometry[] = [];

  constructor(private readonly resort: Resort) {}

  show(id: number | null, spot: { at: Point; radius: number } | null = null): void {
    const { resort } = this;
    const key = `${id}|${spot ? `${Math.round(spot.at.x)},${Math.round(spot.at.z)}` : ''}|${resort.version}`;
    if (key === this.shown) return;
    this.shown = key;
    this.clear();
    const { terrain } = resort;
    if (spot) this.ring(spot.at, spot.radius);
    const building = resort.buildings.find(b => b.id === id);
    if (building) {
      const { type, style, at, turn } = building;
      const mesh = new THREE.Mesh(houseModel(type, style), this.tint);
      const flat = type === 'parking' ? [-21, 0, 21] : [0];
      const ground = Math.max(...flat.flatMap(dx => flat.map(dz => terrain.height(at.x + dx, at.z + dz))));
      mesh.position.set(at.x * SCALE, ground * SCALE, at.z * SCALE);
      mesh.rotation.y = turn;
      mesh.scale.setScalar(1.012);
      this.group.add(mesh);
      this.ring(at, BUILDINGS[type].radius);
    }
    const lift = resort.lifts.find(l => l.id === id);
    if (lift) {
      this.line([{ ...lift.bottom, at: 0 }, { ...lift.top, at: lift.length }], [0], 5);
      this.ring(lift.bottom, 20);
      this.ring(lift.top, 20);
    }
    const slope = id === null ? undefined : resort.runOf(id);
    if (slope) this.line(slope.path, [-slope.width / 2 - 3, slope.width / 2 + 3], slope.use === 'trail' ? 3 : 5);
  }

  private ring(at: Point, radius: number): void {
    // Lines are one pixel wide, so a few of them side by side.
    for (const wider of [0, 0.7, 1.4]) {
      const ring = ringOnGround(this.resort.terrain, at, radius + wider, COLOR);
      this.group.add(ring);
      this.own.push(ring.geometry);
    }
  }

  private line(path: PathPoint[], sides: number[], width: number): void {
    for (const side of sides) {
      const rails = [side - width / 2, side + width / 2].map(offset => ({ offset: () => offset, color: tone, opacity: 0.95 }));
      const mesh = new THREE.Mesh(strip(this.resort.terrain, path, { rails, above: 2.6 }), this.band);
      mesh.renderOrder = 4;
      this.group.add(mesh);
      this.own.push(mesh.geometry);
    }
  }

  private clear(): void {
    this.group.clear();
    for (const geometry of this.own) geometry.dispose();
    this.own = [];
  }

  dispose(): void {
    this.clear();
    this.group.removeFromParent();
  }
}
