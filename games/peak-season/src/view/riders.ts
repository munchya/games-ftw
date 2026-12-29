import * as THREE from 'three';
import { grained } from './grain';
import { ball, bone, box, merged, painted, soft } from './world';

type Vec = THREE.Vector3;
const vec = (x = 0, y = 0, z = 0): Vec => new THREE.Vector3(x, y, z);

/** How someone holds themselves. Everything is measured in meters and radians; they face +z and stand on 0. */
export interface Stance {
  gear: 'skis' | 'board';
  /** 0 is upright, 1 is a racing tuck. */
  low: number;
  /** How far they lean into the turn, as an angle. Positive is to the right. */
  lean: number;
  /** 0 to 1: skis pushed apart into a wedge, as beginners do. */
  wedge?: number;
  /** 0 to 1: arms out and knees pulled up, in the air. */
  air?: number;
  /** A clock for small movements. */
  time?: number;
}

export interface Clothes {
  jacket: THREE.Color;
  trousers: THREE.Color;
  helmet: THREE.Color;
  gear: THREE.Color;
}

const DARK = 0x1a1f2e;
const SKIN = 0xe3ab80;
const STEEL = 0xb4bcc9;
const WHITE = 0xffffff;
const THIGH = 0.45;
const SHIN = 0.45;
const ARM = 0.3;
const FOREARM = 0.29;

/** Body from the hips (0) to the neck, wider than deep, with a hem, a zipper, a collar and seams. */
function torso(): THREE.BufferGeometry {
  const line = [[0.0, -0.1], [0.172, -0.1], [0.178, -0.04], [0.16, 0.08], [0.166, 0.2], [0.188, 0.34], [0.182, 0.42], [0.13, 0.49], [0.078, 0.53], [0.08, 0.575], [0.0, 0.575]].map(([r, y]) => new THREE.Vector2(r, y));
  const body = painted(new THREE.LatheGeometry(line, 22).scale(1.06, 1, 0.74), WHITE);
  const { position, color } = body.attributes;
  for (let i = 0; i < position.count; i++) {
    // Darker shoulders and a lighter band, like on real ski jackets.
    const y = position.getY(i);
    const shade = y > 0.36 ? 0.55 : y < -0.035 ? 0.62 : 1;
    color.setXYZ(i, shade, shade, shade);
  }
  return merged(
    body, box(0.012, 0.54, 0.01, 0, 0.23, 0.131, 0x555b66), soft(0.3, 0.035, 0.03, 0, 0.27, 0.115, 0xdfe4ec),
    // A stripe across the back.
    soft(0.3, 0.05, 0.02, 0, 0.3, -0.128, 0xe9edf3),
  );
}

/** Helmet around 0, looking to +z. */
const helmet = (): THREE.BufferGeometry =>
  merged(
    painted(new THREE.SphereGeometry(0.132, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(0.94, 1, 1.1).rotateX(-0.16).translate(0, 0.02, -0.008), WHITE),
    painted(new THREE.TorusGeometry(0.128, 0.009, 6, 26).scale(0.94, 1.1, 1).rotateX(Math.PI / 2 - 0.16).translate(0, 0.004, -0.006), 0x9aa0ab),
    ...[-1, 1].flatMap(x => [ball(0.045, x * 0.105, -0.035, -0.012, 0xb9bec8, 10), soft(0.012, 0.012, 0.09, x * 0.045, 0.148, -0.03, 0x4a505c)]),
  );
const face = (): THREE.BufferGeometry =>
  merged(
    ball(0.108, 0, -0.012, 0.002, SKIN, 14), ball(0.018, 0, -0.034, 0.112, SKIN, 8),
    // Goggles with a mirrored lens and the strap around the helmet; a neck warmer below.
    soft(0.182, 0.082, 0.06, 0, 0.018, 0.088, DARK, 0.45), soft(0.16, 0.062, 0.05, 0, 0.018, 0.1, 0xf07f2a, 0.48), soft(0.075, 0.056, 0.05, 0.036, 0.019, 0.1012, 0x9a55d8, 0.48),
    painted(new THREE.TorusGeometry(0.135, 0.011, 6, 26).scale(0.94, 1.1, 1).rotateX(Math.PI / 2 - 0.08).translate(0, 0.03, -0.006), DARK),
    painted(new THREE.CylinderGeometry(0.07, 0.085, 0.08, 14).translate(0, -0.1, -0.005), 0x2f3a55),
  );
const boot = (): THREE.BufferGeometry =>
  merged(
    soft(0.105, 0.1, 0.3, 0, 0.075, 0.03, DARK), painted(new THREE.CylinderGeometry(0.068, 0.062, 0.24, 12).rotateX(0.22).translate(0, 0.21, 0.0), DARK),
    ...[0.12, 0.19, 0.27].map((y, i) => box(0.125, 0.014, 0.05, 0, y, 0.06 + (i === 0 ? 0.05 : 0.012), STEEL)), box(0.09, 0.03, 0.05, 0, 0.032, 0.2, 0xd8392b), box(0.09, 0.05, 0.05, 0, 0.04, -0.13, 0xd8392b),
  );

/** A ski with a waist and a tip that bends up, made of cross sections. */
function plank(sections: [z: number, half: number, up: number][], thick: number): THREE.BufferGeometry {
  const position: number[] = [];
  const color: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], shade: number) => {
    position.push(...a, ...b, ...c, ...c, ...b, ...d);
    for (let i = 0; i < 6; i++) color.push(shade, shade, shade);
  };
  for (let i = 1; i < sections.length; i++) {
    const [[z0, w0, u0], [z1, w1, u1]] = [sections[i - 1], sections[i]];
    const top = 1;
    quad([-w0, u0 + thick, z0], [-w1, u1 + thick, z1], [w0, u0 + thick, z0], [w1, u1 + thick, z1], i % 5 === 0 ? 0.45 : top);
    quad([w0, u0, z0], [w1, u1, z1], [-w0, u0, z0], [-w1, u1, z1], 0.3);
    quad([w0, u0 + thick, z0], [w1, u1 + thick, z1], [w0, u0, z0], [w1, u1, z1], 0.25);
    quad([-w0, u0, z0], [-w1, u1, z1], [-w0, u0 + thick, z0], [-w1, u1 + thick, z1], 0.25);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.computeVertexNormals();
  return geometry;
}
const ski = () => plank([[-0.8, 0.03, 0.03], [-0.76, 0.052, 0.008], [-0.5, 0.05, 0], [-0.2, 0.041, 0], [0.1, 0.038, 0], [0.4, 0.044, 0], [0.68, 0.057, 0.004], [0.8, 0.057, 0.032], [0.88, 0.044, 0.078], [0.93, 0.016, 0.12]], 0.014);
const board = () => plank([[-0.8, 0.05, 0.075], [-0.76, 0.1, 0.05], [-0.66, 0.142, 0.012], [-0.5, 0.147, 0], [-0.2, 0.13, 0], [0, 0.126, 0], [0.2, 0.13, 0], [0.5, 0.147, 0], [0.66, 0.142, 0.012], [0.76, 0.1, 0.05], [0.8, 0.05, 0.075]], 0.014);
/** A pole from the hand (0) down to -1.12. */
const pole = (): THREE.BufferGeometry =>
  merged(bone([0, 0.05, 0], [0, -0.09, 0], 0.017, 0.015, DARK, 8), bone([0, -0.09, 0], [0, -1.12, 0], 0.0095, 0.006, STEEL, 7), painted(new THREE.CylinderGeometry(0.012, 0.042, 0.02, 10).translate(0, -1.05, 0), DARK));

const stick = (): THREE.BufferGeometry => painted(new THREE.CylinderGeometry(0.82, 1, 1, 12, 1, true).translate(0, 0.5, 0), WHITE);
const joint = (): THREE.BufferGeometry => painted(new THREE.SphereGeometry(1, 12, 9), WHITE);

const fabric = () => grained(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }), { name: 'suit', look: 'thing', amount: 0.35 });
const hard = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.05, side: THREE.DoubleSide });

/** How many of each part one person has. */
const PARTS = { stick: 8, joint: 9, torso: 1, helmet: 1, face: 1, boot: 2, ski: 2, board: 1, pole: 2 };
type Part = keyof typeof PARTS;
const SHAPES: Record<Part, { shape: () => THREE.BufferGeometry; soft: boolean }> = {
  stick: { shape: stick, soft: true }, joint: { shape: joint, soft: true }, torso: { shape: torso, soft: true }, helmet: { shape: helmet, soft: false }, face: { shape: face, soft: false },
  boot: { shape: boot, soft: false }, ski: { shape: ski, soft: false }, board: { shape: board, soft: false }, pole: { shape: pole, soft: false },
};
const GLOVE = new THREE.Color(DARK);
const PLAIN = new THREE.Color(WHITE);
const UP = vec(0, 1, 0);

/** Skiers and snowboarders with real joints, for looking at them from close by. Every frame: `begin`, `add` for each, `end`. */
export class Riders {
  readonly meshes: THREE.InstancedMesh[];
  private readonly parts: Record<Part, THREE.InstancedMesh>;
  private people = 0;
  private root = new THREE.Matrix4();
  private readonly local = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();
  private readonly size = vec();

  constructor(private readonly most: number) {
    const [cloth, shell] = [fabric(), hard()];
    this.parts = Object.fromEntries(
      Object.entries(SHAPES).map(([name, { shape, soft: woven }]) => {
        const mesh = new THREE.InstancedMesh(shape(), woven ? cloth : shell, PARTS[name as Part] * most);
        mesh.frustumCulled = false;
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.setColorAt(0, PLAIN);
        mesh.count = 0;
        return [name, mesh];
      }),
    ) as unknown as Record<Part, THREE.InstancedMesh>;
    this.meshes = Object.values(this.parts);
  }

  begin(): void {
    this.people = 0;
    for (const mesh of this.meshes) mesh.count = 0;
  }

  private put(part: Part, at: Vec, turn: THREE.Quaternion, color: THREE.Color, x = 1, y = x, z = x): void {
    const mesh = this.parts[part];
    const i = mesh.count++;
    mesh.setMatrixAt(i, this.local.compose(at, turn, this.size.set(x, y, z)).premultiply(this.root));
    mesh.setColorAt(i, color);
  }
  /** A limb between two joints. */
  private limb(a: Vec, b: Vec, r: number, color: THREE.Color): void {
    const way = b.clone().sub(a);
    const length = way.length() || 0.001;
    this.put('stick', a, this.turn.setFromUnitVectors(UP, way.divideScalar(length)), color, r, length, r);
  }
  private knob(at: Vec, r: number, color: THREE.Color): void {
    this.put('joint', at, this.turn.identity(), color, r);
  }

  /** `root` puts them into the world; it also turns meters into units. */
  add(root: THREE.Matrix4, { gear, low, lean, wedge = 0, air = 0, time = 0 }: Stance, clothes: Clothes): void {
    if (this.people >= this.most) return;
    this.people++;
    this.root.copy(root);
    const { jacket, trousers } = clothes;
    // To the right is -x for someone who faces +z.
    const [sin, cos] = [Math.sin(lean), Math.cos(lean)];
    const onBoard = gear === 'board';
    const breath = Math.sin(time * 5.2) * 0.012 * (1 - low);
    const high = 0.88 - low * 0.34 - Math.abs(lean) * 0.14 - air * 0.16 + breath;
    // On a board everything is turned sideways: the feet are along it, and the chest looks across.
    const spin = onBoard ? 1.12 : 0;
    const around = new THREE.Quaternion().setFromAxisAngle(UP, spin);
    const side = vec(1, 0, 0).applyQuaternion(around);
    const front = vec(0, 0, 1).applyQuaternion(around);
    const tilt = new THREE.Quaternion().setFromAxisAngle(vec(0, 0, 1), lean);

    const feet = [-1, 1].map(s => {
      if (onBoard) return vec(0, 0.02, s * 0.26).applyQuaternion(tilt);
      // The inner ski is a bit ahead, and the inner leg is bent more.
      const apart = 0.13 + low * 0.03 + Math.abs(lean) * 0.07 + wedge * 0.17;
      const foot = vec(s * apart, 0, -s * lean * 0.16);
      foot.y = Math.max(0, -s * sin * apart * 0.2);
      return foot;
    });
    const hip = vec(-sin * high * 0.86, 0.1 + cos * high, 0).addScaledVector(front, -0.13 - low * 0.17);
    // The upper body stays more upright than the legs, and looks downhill.
    const bend = 0.42 + low * 0.74 - air * 0.12;
    const body = new THREE.Quaternion().setFromAxisAngle(vec(0, 0, 1), lean * 0.42).multiply(new THREE.Quaternion().setFromAxisAngle(UP, spin + lean * 0.22)).multiply(new THREE.Quaternion().setFromAxisAngle(vec(1, 0, 0), bend));
    const on = (x: number, y: number, z: number) => vec(x, y, z).applyQuaternion(body).add(hip);

    [-1, 1].forEach((s, i) => {
      const foot = feet[i];
      const edge = new THREE.Quaternion().setFromAxisAngle(vec(0, 0, 1), lean * 1.05);
      const yaw = new THREE.Quaternion().setFromAxisAngle(UP, onBoard ? Math.PI / 2 - s * 0.16 : -s * wedge * 0.3);
      const stand = edge.clone().multiply(yaw);
      this.put('boot', foot, stand, PLAIN);
      if (!onBoard) this.put('ski', foot, stand, clothes.gear);
      const ankle = vec(0, 0.3, onBoard ? 0.01 : 0.03).applyQuaternion(stand).add(foot);
      const socket = hip.clone().addScaledVector(onBoard ? vec(0, 0, 1) : side, s * 0.095);
      const knee = between(socket, ankle, THIGH, SHIN - 0.12, front.clone().addScaledVector(onBoard ? vec(0, 0, 1) : side, s * (onBoard ? 0.3 : 0.12 - wedge * 0.5)));
      this.limb(socket, knee, 0.092, trousers);
      this.limb(knee, ankle, 0.078, trousers);
      this.knob(knee, 0.077, trousers);

      const shoulder = on(s * 0.2, 0.42, 0);
      const wave = Math.sin(time * 3.1 + s) * 0.02;
      const hand = onBoard
        // Arms out for balance.
        ? on(s * (0.52 + air * 0.12), 0.24 + s * lean * 0.18 + wave + air * 0.18, 0.16 + low * 0.1)
        : on(s * (0.42 - low * 0.33 + air * 0.2), 0.2 + low * 0.18 + wave + air * 0.12 - s * lean * 0.06, 0.4 + low * 0.08 - air * 0.12);
      const elbow = between(shoulder, hand, ARM, FOREARM, vec(s * 0.7, -0.8, -0.35).applyQuaternion(body));
      this.limb(shoulder, elbow, 0.064, jacket);
      this.limb(elbow, hand, 0.054, jacket);
      this.knob(shoulder, 0.077, jacket);
      this.knob(elbow, 0.054, jacket);
      this.knob(hand, 0.058, GLOVE);
      if (onBoard) return;
      // Poles trail behind, and lie under the arms in a tuck.
      const down = vec(s * (0.16 - low * 0.06), -0.78 + low * 0.66, -0.55 - low * 0.5).normalize();
      this.put('pole', hand, this.turn.setFromUnitVectors(UP, down.negate()), PLAIN);
    });
    if (onBoard) this.put('board', vec(0, 0, 0), tilt, clothes.gear);
    this.knob(on(0, -0.075, 0.015), 0.128, trousers);
    this.put('torso', hip, body, jacket);
    // The eyes stay on the way down.
    const head = on(0, 0.665, 0.035 - low * 0.03);
    const look = new THREE.Quaternion().setFromAxisAngle(vec(0, 0, 1), lean * 0.22).multiply(new THREE.Quaternion().setFromAxisAngle(UP, spin * 0.2 - lean * 0.4)).multiply(new THREE.Quaternion().setFromAxisAngle(vec(1, 0, 0), 0.1 + low * 0.16));
    this.put('face', head, look, PLAIN);
    this.put('helmet', head, look, clothes.helmet);
  }

  end(): void {
    for (const mesh of this.meshes) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      for (const values of [mesh.instanceMatrix, mesh.instanceColor!]) {
        values.clearUpdateRanges();
        values.addUpdateRange(0, mesh.count * values.itemSize);
        values.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
  }
}

/** Where a knee or an elbow is: it bends toward `out`. */
function between(a: Vec, b: Vec, first: number, second: number, out: Vec): Vec {
  const way = b.clone().sub(a);
  const d = Math.min(way.length(), first + second - 0.002) || 0.001;
  way.normalize();
  const along = (first * first - second * second + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, first * first - along * along));
  const bend = out.clone().addScaledVector(way, -out.dot(way)).normalize();
  return a.clone().addScaledVector(way, along).addScaledVector(bend, off);
}

const JACKETS = [0xe63975, 0xffb703, 0x4338ca, 0x1f9d8a, 0xe4572e, 0x2f7de1, 0x7cb518, 0xf4f1e8, 0x9b2f8f, 0x23395d, 0xf08bb4, 0x38b6d8].map(c => new THREE.Color(c));
const TROUSERS = [0x2b3247, 0x20242e, 0x4b5468, 0x8a7a63, 0x3f5a4c, 0x6b3f46, 0xcfd5de, 0x23395d].map(c => new THREE.Color(c));
const HARD = [0xf4f6fa, 0x2f343f, 0xe0402f, 0x2f7de1, 0xf2c200, 0x35a853, 0xe07a1f, 0x9b5fc0].map(c => new THREE.Color(c));
/** The same clothes for the same person every time. */
export const clothesFor = (id: number): Clothes => ({
  jacket: JACKETS[(id * 7 + Math.floor(id / 12)) % JACKETS.length],
  trousers: TROUSERS[(id * 5) % TROUSERS.length],
  helmet: HARD[(id * 3 + Math.floor(id / 8)) % HARD.length],
  gear: HARD[(id * 5 + 2 + Math.floor(id / 8)) % HARD.length],
});
export const PLAYER: Clothes = { jacket: new THREE.Color(0xf4511e), trousers: new THREE.Color(0x1f2a44), helmet: new THREE.Color(0xf7f9fc), gear: new THREE.Color(0xffc21a) };
