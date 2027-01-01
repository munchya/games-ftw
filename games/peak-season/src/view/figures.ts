import * as THREE from 'three';
import { bodies, type Detail } from '../people/bodies';
import { BONE_NUMBERS, writeBones } from '../people/bones';
import { STUFF } from '../people/cloth';
import { dress } from '../people/persons';
import { type Joints, solve, type Stance } from '../people/pose';
import { grained } from './grain';
import { sight } from './sight';
import { bone, FAR, merged, painted, SCALE, soft } from './world';

type Geometry = THREE.BufferGeometry;
interface Figure {
  /** These three take a color of their own for each person. */
  jacket: Geometry;
  trousers: Geometry;
  gear: Geometry;
  /** Face, goggles, gloves, boots and poles. */
  rest: Geometry;
}
/** The same figure close up and from far away. */
interface Model {
  near: Figure;
  far: Figure;
}

/** People on the map are drawn larger than they are: units to a meter at size 1. */
export const MAP = 0.065;
/** Where everything goes, and its color. White is what each person chooses. */
const PARTS: Record<number, [keyof Figure, number]> = {
  [STUFF.jacket]: ['jacket', 0xffffff], [STUFF.collar]: ['jacket', 0x6d7280], [STUFF.trousers]: ['trousers', 0xffffff], [STUFF.helmet]: ['gear', 0xffffff], [STUFF.ski]: ['gear', 0xffffff], [STUFF.board]: ['gear', 0xffffff],
  [STUFF.skin]: ['rest', 0xc98a6b], [STUFF.hair]: ['rest', 0x4c3220], [STUFF.gloves]: ['rest', 0x1b1d24], [STUFF.frame]: ['rest', 0x15171c], [STUFF.lens]: ['rest', 0xe8752e], [STUFF.strap]: ['rest', 0x17181d], [STUFF.tube]: ['rest', 0x20242f],
  [STUFF.boot]: ['rest', 0x3a3f4b], [STUFF.pole]: ['rest', 0xa3acbb], [STUFF.plain]: ['rest', 0xffffff], [STUFF.metal]: ['rest', 0xffffff],
};
/** A whole person who doesn't move, with real clothes in one pose. `low` is how much lower than their feet the figure starts, in meters. */
function figure(joints: Joints, kit: 'skis' | 'board', detail: Detail, low = 0): Figure {
  const all = bodies();
  const { position, normal, skinIndex, skinWeight, paint, index } = dress(all, 'man', kit, detail);
  const numbers = new Float32Array(BONE_NUMBERS);
  writeBones(joints, all.rest('man'), numbers, 0);
  const into: Record<keyof Figure, { position: number[]; normal: number[]; color: number[] }> = { jacket: { position: [], normal: [], color: [] }, trousers: { position: [], normal: [], color: [] }, gear: { position: [], normal: [], color: [] }, rest: { position: [], normal: [], color: [] } };
  const color = new THREE.Color();
  const way = new THREE.Vector3();
  for (const i of index) {
    const [part, hex] = PARTS[paint[i * 4 + 3]];
    const [p, n] = [[0, 0, 0], [0, 0, 0]];
    for (let k = 0; k < 4; k++) {
      const weight = skinWeight[i * 4 + k] / 255;
      if (!weight) continue;
      const o = skinIndex[i * 4 + k] * 12;
      for (let row = 0; row < 3; row++) {
        const [a, b, c, d] = numbers.subarray(o + row * 4, o + row * 4 + 4);
        p[row] += weight * (a * position[i * 3] + b * position[i * 3 + 1] + c * position[i * 3 + 2] + d);
        n[row] += weight * (a * normal[i * 3] + b * normal[i * 3 + 1] + c * normal[i * 3 + 2]);
      }
    }
    way.set(n[0], n[1], n[2]).normalize();
    const { position: at, normal: facing, color: colors } = into[part];
    at.push(p[0] * MAP, (p[1] - low) * MAP, p[2] * MAP);
    facing.push(way.x, way.y, way.z);
    color.set(hex);
    colors.push(...[color.r, color.g, color.b].map((c, k) => c * (paint[i * 4 + k] / 255) ** 2));
  }
  return Object.fromEntries(Object.entries(into).map(([name, arrays]) => {
    const geometry = new THREE.BufferGeometry();
    for (const [k, list] of Object.entries(arrays)) geometry.setAttribute(k, new THREE.Float32BufferAttribute(list, 3));
    return [name, geometry];
  })) as unknown as Figure;
}
const model = (kit: 'skis' | 'board', joints: () => Joints, low = 0): (() => Model) => {
  let made: Model | null = null;
  // Only once somebody needs it, because the bodies have to be loaded first.
  return () => (made ??= { near: figure(joints(), kit, 'middle', low), far: figure(joints(), kit, 'map', low) });
};
const skis = (more: Partial<Stance>): (() => Joints) => () => solve({ gear: 'skis', low: 0.16, lean: 0, ...more });
const board = (more: Partial<Stance>): (() => Joints) => () => solve({ gear: 'board', low: 0.2, lean: 0, ...more });
/** Meters from the snow to the seat of a chair, which is where those who sit are placed. */
export const SEAT = 0.42;

export const FIGURES = {
  /** Bent knees, body forward, hands in front: ready for the next turn. */
  ski: model('skis', skis({ low: 0.3 })),
  /** Waiting for the lift, or walking up. */
  stand: model('skis', skis({ low: 0 })),
  sit: model('skis', skis({ sit: 1 }), SEAT),
};
export const BOARDERS = {
  ride: model('board', board({})),
  /** In the queue and on a button lift. */
  wait: model('board', board({ low: 0 })),
  /** Walking, with the board under one arm. */
  carry: model('board', () => {
    const joints = skis({ low: 0 })();
    const [hand] = joints.hands;
    // Standing on its tail beside them, held by the right hand.
    const at = new THREE.Vector3(hand.x - 0.06, 0.82, hand.z - 0.05);
    return { ...joints, skis: [false, false], grips: [null, null], board: { at, turn: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, Math.PI / 2, 'YXZ')) } };
  }),
  sit: model('board', board({ sit: 1 }), SEAT),
};

/** Someone on a wooden sledge, facing +z. */
export const SLEDGER = ((): (() => Model) => {
  /** How high the sledge is, and where their hips are on it. */
  const [top, hips] = [0.27, 0.4];
  const joints = (): Joints => {
    const j = solve({ gear: 'skis', low: 0, lean: 0, sit: 1 });
    const down = new THREE.Vector3(0, hips - j.hip.y, -j.hip.z - 0.15);
    for (const p of [j.hip, j.head, ...j.sockets, ...j.shoulders, ...j.elbows, ...j.hands]) p.add(down);
    const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.75);
    [-1, 1].forEach((s, i) => {
      const socket = j.sockets[i];
      const knee = new THREE.Vector3(s * 0.16, socket.y + 0.21, 0);
      knee.z = socket.z + Math.sqrt(Math.max(0.01, 0.447 ** 2 - (knee.x - socket.x) ** 2 - (knee.y - socket.y) ** 2));
      j.knees[i] = knee;
      j.ankles[i] = knee.clone().add(new THREE.Vector3(0, -0.32, 0).applyQuaternion(lean));
      j.feet[i] = { at: knee.clone().add(new THREE.Vector3(0, -0.64, 0).applyQuaternion(lean)), turn: lean };
      j.hands[i].set(s * 0.24, hips + 0.02, 0.2);
      j.elbows[i].copy(j.shoulders[i]).lerp(j.hands[i], 0.5).add(new THREE.Vector3(s * 0.09, -0.02, -0.09));
    });
    return { ...j, skis: [false, false], grips: [null, null], board: null };
  };
  const sledge = (): Geometry => {
    const [wood, dark, iron] = [0xb07a40, 0x6b4122, 0x8a93a3];
    return merged(
      ...[-1, 1].flatMap(x => [
        bone([x * 0.23, 0.03, -0.55], [x * 0.23, 0.03, 0.5], 0.018, 0.018, iron, 6), bone([x * 0.23, 0.03, 0.5], [x * 0.21, 0.3, 0.72], 0.022, 0.022, dark, 6),
        ...[-0.34, 0.28].map(z => bone([x * 0.23, 0.03, z], [x * 0.2, top - 0.03, z], 0.024, 0.024, dark, 6)),
      ]),
      ...[-0.165, -0.055, 0.055, 0.165].map(x => soft(0.09, 0.03, 1.02, x, top - 0.02, -0.03, wood)), bone([-0.21, 0.29, 0.7], [0.21, 0.29, 0.7], 0.02, 0.02, dark, 6),
      painted(new THREE.TorusGeometry(0.3, 0.008, 5, 16, Math.PI).rotateX(Math.PI / 2 - 0.25).translate(0, 0.3, 0.45), 0xc83828),
    ).scale(MAP, MAP, MAP);
  };
  const seated = (detail: Detail): Figure => {
    const all = figure(joints(), 'skis', detail);
    return { ...all, rest: merged(all.rest, sledge()) };
  };
  let made: Model | null = null;
  return () => (made ??= { near: seated('near'), far: seated('map') });
})();

const cloth = (): THREE.MeshStandardMaterial => grained(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), { name: 'cloth', look: 'thing', amount: 0.7 });
const shiny = (): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, side: THREE.DoubleSide });

const TROUSERS = [0x2b3247, 0x3c4356, 0x5b6478, 0x20242e, 0x8a7a63, 0x3f5a4c, 0x6b3f46, 0xd9dde4].map(c => new THREE.Color(c));
const GEAR = [0xf4f6fa, 0x2f343f, 0xe0402f, 0x2f7de1, 0xf2c200, 0x35a853, 0xe07a1f, 0x9b5fc0].map(c => new THREE.Color(c));

/** Many people in the same pose. Every frame: `begin`, `add` for each, `end`. */
export class Crowd {
  readonly meshes: THREE.InstancedMesh[];
  private count = 0;
  private readonly model: Model;

  constructor(model: () => Model, private readonly most: number) {
    this.model = model();
    const fabric = cloth();
    const { jacket, trousers, gear, rest } = this.model.near;
    this.meshes = [new THREE.InstancedMesh(jacket, fabric, most), new THREE.InstancedMesh(trousers, fabric, most), new THREE.InstancedMesh(gear, shiny(), most), new THREE.InstancedMesh(rest, shiny(), most)];
    for (const mesh of this.meshes) {
      mesh.frustumCulled = false;
      mesh.count = 0;
    }
    // All parts of a person are at the same place.
    for (const mesh of this.meshes) mesh.instanceMatrix = this.meshes[0].instanceMatrix;
    for (const mesh of this.meshes.slice(0, 3)) mesh.setColorAt(0, TROUSERS[0]);
  }

  /** `size` is how much larger people are drawn, which grows with the distance. */
  begin(size: number, simple = size > FAR): void {
    const { jacket, trousers, gear, rest } = simple ? this.model.far : this.model.near;
    [jacket, trousers, gear, rest].forEach((geometry, i) => (this.meshes[i].geometry = geometry));
    this.count = 0;
  }

  /** `id` decides on trousers, helmet and skis or board, so everyone keeps theirs. */
  add(matrix: THREE.Matrix4, color: THREE.Color, id: number): void {
    const { elements: e } = matrix;
    if (this.count >= this.most || !sight.has(e[12] / SCALE, e[13] / SCALE, e[14] / SCALE)) return;
    const i = this.count++;
    this.meshes[0].setMatrixAt(i, matrix);
    this.meshes[0].setColorAt(i, color);
    this.meshes[1].setColorAt(i, TROUSERS[(id * 5) % TROUSERS.length]);
    this.meshes[2].setColorAt(i, GEAR[(id * 3 + Math.floor(id / 8)) % GEAR.length]);
  }

  end(): void {
    const { count } = this;
    for (const mesh of this.meshes) {
      mesh.count = count;
      mesh.visible = count > 0;
    }
    if (count === 0) return;
    // Only what is used goes to the graphics card.
    for (const values of [this.meshes[0].instanceMatrix, ...this.meshes.map(m => m.instanceColor)]) {
      if (!values) continue;
      values.clearUpdateRanges();
      values.addUpdateRange(0, count * values.itemSize);
      values.needsUpdate = true;
    }
  }
}
