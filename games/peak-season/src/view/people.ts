import * as THREE from 'three';
import type { Pose } from '../sim/nightlife';
import type { Terrain } from '../sim/terrain';
import { grained } from './grain';
import { isClose } from './closeup';
import { ICE_LOW, iceHeight } from './nightlife';
import { box, merged, nightGlow, painted, SCALE } from './world';

const COATS = [0x5b7f95, 0x9a5a48, 0x4f7a5b, 0x8a4f7d, 0xc9a86a, 0x3f5a8a, 0xb8434a, 0x6d7480];
const DOGS = [0x8a5a34, 0x3a3230, 0xd9c3a0, 0xe9e4dc];
const HIP = 0.034;

// A person in a winter coat, without skis.
const coat = merged(
  painted(new THREE.CylinderGeometry(0.0125, 0.0185, 0.038, 10).translate(0, 0.05, 0), 0xffffff),
  ...[-1, 1].map(side => painted(new THREE.BoxGeometry(0.0085, 0.026, 0.009).rotateX(-0.55).translate(side * 0.019, 0.054, 0.007), 0xffffff)),
  painted(new THREE.SphereGeometry(0.0145, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5).translate(0, 0.0835, -0.001), 0xffffff),
);
coat.deleteAttribute('color');
const head = merged(
  painted(new THREE.SphereGeometry(0.0135, 10, 8).translate(0, 0.08, 0), 0xeab98f),
  painted(new THREE.SphereGeometry(0.0048, 6, 5).translate(0, 0.1, -0.001), 0xf4f6fa),
  painted(new THREE.TorusGeometry(0.0115, 0.0038, 6, 12).rotateX(Math.PI / 2).translate(0, 0.0695, 0), 0xf4f6fa),
  ...[-1, 1].map(side => box(0.007, 0.007, 0.007, side * 0.019, 0.043, 0.015, 0x2b3247)),
);
const leg = merged(box(0.011, 0.03, 0.012, 0, -0.015, 0, 0x2b3247), box(0.012, 0.008, 0.019, 0, -0.03, 0.003, 0x1a1f2e));

/** People stay readable in the dark: lamps and fires light them a little. */
const lit = (material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
  material.onBeforeCompile = shader => {
    shader.uniforms.nightGlow = nightGlow;
    shader.fragmentShader = `uniform float nightGlow;\n${shader.fragmentShader}`.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n    totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.86, 0.66) * nightGlow * 0.42;',
    );
  };
  return material;
};

/** Facing +z, as the people do. */
const dog = merged(
  box(0.011, 0.011, 0.028, 0, 0.018, 0, 0xffffff), box(0.01, 0.011, 0.012, 0, 0.027, 0.018, 0xffffff), box(0.006, 0.005, 0.008, 0, 0.025, 0.026, 0xffffff),
  painted(new THREE.BoxGeometry(0.003, 0.014, 0.003).rotateX(-0.6).translate(0, 0.027, -0.017), 0xffffff),
  ...[-1, 1].flatMap(x => [-1, 1].map(z => box(0.0035, 0.014, 0.0035, x * 0.0035, 0.007, z * 0.011, 0xffffff))),
);
dog.deleteAttribute('color');

export interface Looks {
  /** 0 to 1, so not everyone looks and moves the same. */
  luck: number;
  child: boolean;
  dog?: boolean;
  /** Of the coat, for guests. */
  color?: number | null;
}

/** People in winter coats, without skis. Every frame: `begin`, `add` for each, `end`. */
export class People {
  readonly group = new THREE.Group();
  private readonly coats: THREE.InstancedMesh;
  private readonly heads: THREE.InstancedMesh;
  private readonly legs: THREE.InstancedMesh;
  private readonly dogs: THREE.InstancedMesh;
  private readonly person = new THREE.Matrix4();
  private readonly part = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly scale = new THREE.Vector3();
  private readonly color = new THREE.Color();

  constructor(private readonly most: number) {
    const plain = grained(lit(new THREE.MeshStandardMaterial({ roughness: 0.8 })), { name: 'coat', look: 'thing', amount: 0.8 });
    const colored = grained(lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })), { name: 'body', look: 'thing', amount: 0.6 });
    this.coats = new THREE.InstancedMesh(coat, plain, most);
    this.heads = new THREE.InstancedMesh(head, colored, most);
    this.legs = new THREE.InstancedMesh(leg, colored, most * 2);
    this.dogs = new THREE.InstancedMesh(dog, plain, most);
    for (const mesh of this.meshes) {
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.group.add(mesh);
    }
    for (const mesh of [this.coats, this.dogs]) mesh.setColorAt(0, new THREE.Color());
  }

  private get meshes(): THREE.InstancedMesh[] {
    return [this.coats, this.heads, this.legs, this.dogs];
  }

  begin(): void {
    for (const mesh of this.meshes) mesh.count = 0;
  }

  add(terrain: Terrain, pose: Pose, { luck, child, dog: withDog, color }: Looks, time: number, size: number): void {
    const n = this.coats.count;
    if (n >= this.most) return;
    const { person, part, position, turn, euler, scale } = this;
    const { meeting, doing } = pose;
    const beat = time * (1 + luck * 0.5) + luck * 40;
    let [bob, lean, swing, look] = [0, 0, 0, 0];
    if (doing === 'walking' || doing === 'running') {
      const pace = doing === 'running' ? 15 : 11;
      swing = Math.sin(beat * pace) * (doing === 'running' ? 0.9 : 0.65);
      bob = Math.abs(Math.cos(beat * pace)) * (doing === 'running' ? 0.006 : 0.0025);
    } else if (doing === 'skating') {
      swing = Math.sin(beat * 4) * 0.5;
      lean = Math.sin(beat * 4) * 0.12;
    } else {
      // They talk: one nods and turns to a neighbor, then another.
      const talks = Math.max(0, Math.sin(beat * 0.9));
      look = Math.sin(beat * 0.6) * 0.45;
      bob = talks * Math.abs(Math.sin(beat * 7)) * (doing === 'sitting' ? 0.0015 : 0.004);
    }
    const ground = doing === 'skating' && meeting ? iceHeight(terrain, meeting) + 0.6 * (isClose(size) ? ICE_LOW : 1) : terrain.height(pose.x, pose.z) + (isClose(size) ? 0.2 : 0.4);
    const s = Math.min(1.45, size);
    const big = s * (child ? 0.68 : 0.95 + luck * 0.12);
    // Sitting, the hips are on the stool.
    position.set(pose.x * SCALE, ground * SCALE + (bob + (doing === 'sitting' ? 0.026 - HIP : 0)) * big, pose.z * SCALE);
    person.compose(position, turn.setFromEuler(euler.set(doing === 'skating' ? 0.16 : 0, pose.face + look, lean)), scale.setScalar(big));
    this.coats.setMatrixAt(n, person);
    this.heads.setMatrixAt(n, person);
    this.coats.setColorAt(n, this.color.set(color ?? COATS[Math.floor(luck * 997) % COATS.length]).offsetHSL((luck - 0.5) * 0.05, 0, (luck - 0.5) * 0.12));
    for (const side of [-1, 1]) {
      part.makeRotationX(doing === 'sitting' ? -1.35 : swing * side).setPosition(side * 0.0085, HIP, 0);
      this.legs.setMatrixAt(n * 2 + (side + 1) / 2, part.premultiply(person));
    }
    this.coats.count = this.heads.count = n + 1;
    this.legs.count = (n + 1) * 2;
    if (!withDog) return;
    // On their left, a step ahead.
    const [x, z] = [pose.x + (Math.cos(pose.face) * 4 + Math.sin(pose.face) * 2) * s, pose.z + (-Math.sin(pose.face) * 4 + Math.cos(pose.face) * 2) * s];
    position.set(x * SCALE, (terrain.height(x, z) + 0.4) * SCALE + bob * 1.5 * s, z * SCALE);
    person.compose(position, turn.setFromEuler(euler.set(0, pose.face + Math.sin(beat * 2) * 0.12, 0)), scale.setScalar(s));
    this.dogs.setMatrixAt(this.dogs.count, person);
    this.dogs.setColorAt(this.dogs.count++, this.color.set(DOGS[Math.floor(luck * 613) % DOGS.length]));
  }

  end(): void {
    for (const mesh of this.meshes) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const mesh of this.meshes) mesh.dispose();
  }
}
