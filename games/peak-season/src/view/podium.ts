import * as THREE from 'three';
import { type Course, spotOn } from '../sim/race';
import type { Terrain } from '../sim/terrain';
import { type Look, type Riders } from './riders';
import { ABOVE } from './slopes';
import { box, dispose, merged, SCALE, toy } from './world';

/** Steps for first, second and third: meters to the left of the middle and up. */
const STEPS = [{ aside: 0, high: 0.95, hex: '#e8b93a' }, { aside: -1.25, high: 0.62, hex: '#b9c3cf' }, { aside: 1.25, high: 0.4, hex: '#c98350' }];
const WIDE = 1.2;
/** Meters behind the finish. */
const AFTER = 8;
const PAPERS = 220;
const COLORS = [0xffc93c, 0xe02a30, 0x2f7de1, 0x35a853, 0xffffff, 0xe63975];

function number(text: string, ground: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  c.fillStyle = ground;
  c.fillRect(0, 0, 128, 128);
  c.fillStyle = '#12302f';
  c.font = "850 104px 'Sofia Sans Condensed', sans-serif";
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, 64, 72);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** The three fastest, behind the finish of a race, with bits of paper in the air. */
export class Podium {
  readonly group = new THREE.Group();
  private readonly own: { dispose(): void }[] = [];
  private readonly place = new THREE.Matrix4();
  private readonly base: THREE.Vector3;
  private readonly facing: number;
  private readonly papers: THREE.InstancedMesh;
  private readonly bits = Array.from({ length: PAPERS }, () => ({ x: (Math.random() - 0.5) * 9, y: 2.5 + Math.random() * 6, z: (Math.random() - 0.5) * 5, turn: Math.random() * 6, fast: 0.6 + Math.random() * 0.7 }));
  private clock = 0;

  /** `people` in the order in which they came. */
  constructor(terrain: Terrain, course: Course, private readonly people: Look[]) {
    const spot = spotOn(course.path, course.finish + AFTER, 0);
    this.facing = Math.atan2(spot.fx, spot.fz);
    const [c, s] = [Math.cos(this.facing), Math.sin(this.facing)];
    // Level on a slope: its lower side stands on the snow, and the rest is dug in.
    const ground = (x: number, z: number) => terrain.height(spot.x + x * c + z * s, spot.z - x * s + z * c);
    const high = Math.max(...[-2, 0, 2].flatMap(x => [-0.7, 0.7].map(z => ground(x, z)))) + ABOVE.close;
    this.base = new THREE.Vector3(spot.x, high, spot.z);
    this.place.compose(this.base.clone().multiplyScalar(SCALE), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.facing), new THREE.Vector3().setScalar(SCALE));
    const inside = new THREE.Group();
    inside.applyMatrix4(this.place);
    const steps = new THREE.Mesh(merged(...STEPS.flatMap(({ aside, high: h }) => [box(WIDE, h + 2, 1.1, aside, h / 2 - 1, 0, 0xf4f7fb), box(WIDE, 0.05, 1.16, aside, h, 0, 0x113f3c)])), toy);
    steps.castShadow = steps.receiveShadow = true;
    inside.add(steps);
    STEPS.forEach(({ aside, high: h, hex }, i) => {
      const map = number(`${i + 1}`, hex);
      const material = new THREE.MeshStandardMaterial({ map, roughness: 0.7 });
      const size = Math.min(0.5, h * 0.8);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
      sign.position.set(aside, h / 2, 0.56);
      const gold = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.25, metalness: 0.6 });
      const medal = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.015, 20).rotateX(Math.PI / 2), gold);
      medal.position.set(aside, h + 1.26, 0.17);
      this.own.push(map, material, gold);
      inside.add(sign, medal);
    });
    const paper = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    this.own.push(paper);
    this.papers = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.07, 0.11), paper, PAPERS);
    this.papers.frustumCulled = false;
    this.bits.forEach((_, i) => this.papers.setColorAt(i, new THREE.Color(COLORS[i % COLORS.length])));
    inside.add(this.papers);
    this.group.add(inside);
  }

  update(seconds: number): void {
    this.clock += seconds;
    const matrix = new THREE.Matrix4();
    this.bits.forEach((b, i) => {
      b.y -= b.fast * seconds;
      if (b.y < 0) b.y += 7;
      const swing = this.clock * 2 + b.turn;
      matrix.compose(new THREE.Vector3(b.x + Math.sin(swing) * 0.2, b.y, b.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(swing * 1.7, b.turn, swing)), new THREE.Vector3(1, 1, 1));
      this.papers.setMatrixAt(i, matrix);
    });
    this.papers.instanceMatrix.needsUpdate = true;
  }

  /** The three on their steps, in the same crowd as everybody else. */
  add(riders: Riders): void {
    this.people.forEach((clothes, i) => {
      const { aside, high } = STEPS[i];
      riders.add(this.place.clone().multiply(new THREE.Matrix4().makeTranslation(aside, high + 0.02, 0)), { gear: clothes.nordic ? 'nordic' : 'skis', low: 0, lean: 0, cheer: 1, time: this.clock + i * 1.3 }, clothes);
    });
  }

  /** From further down, a little to the side, with the finish behind them. */
  camera(): { eye: THREE.Vector3; aim: THREE.Vector3; roll: number; wide: number } {
    const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(this.place);
    const way = Math.sin(this.clock * 0.25) * 0.38 - 0.12;
    return { eye: at(Math.sin(way) * 6.4, 1.5, Math.cos(way) * 6.4), aim: at(0, 1.05, 0), roll: 0, wide: 50 };
  }

  end(): void {
    this.group.removeFromParent();
    dispose(this.group);
    for (const thing of this.own) thing.dispose();
  }
}
