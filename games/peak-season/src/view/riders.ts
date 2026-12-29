import * as THREE from 'three';
import { BOARDS, GOGGLES, HELMETS, JACKETS as MAKERS, SKIS } from '../data/brands';
import { grained } from './grain';
import { BIBS, chooses, LABELS, prints } from './prints';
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
  /** Pushing with both poles: how far the arms are back, 0 to 1, and how much of this pose they are in. */
  stroke?: number;
  poling?: number;
  /** Which part of the push it is, which push, how deep the crouch before it is, and where the pole tips are ahead of the feet. */
  push?: { phase: number; count: number; wind: number; tips: number };
  /** A clock for small movements. */
  time?: number;
  /** 0 to 1: arms and legs thrown about in a fall, and how far that fall is. */
  flail?: number;
  fall?: number;
  /** Where the feet are instead of below the body, and which way the skis point there. */
  legs?: { set: number; at: THREE.Vector3; turn: THREE.Quaternion };
  /** 0 to 1: a hand on the ski or the edge of the board, sitting on a chairlift, and both arms up on the podium, without skis and poles. */
  grab?: number;
  sit?: number;
  cheer?: number;
  /** Skis that came off, by foot: left, right. */
  lost?: readonly boolean[];
}

export interface Clothes {
  jacket: THREE.Color;
  trousers: THREE.Color;
  helmet: THREE.Color;
  boot: THREE.Color;
  pole: THREE.Color;
  /** Which design each thing has, counted in its list of brands. */
  ski: number;
  board: number;
  goggles: number;
  shell: number;
  maker: number;
  /** Which of the race numbers they wear over the jacket. */
  bib?: number;
  /** Meters of ski, if it isn't an everyday one. */
  long?: number;
}

const DARK = 0x1a1f2e;
const SKIN = 0xe3ab80;
const STEEL = 0xb4bcc9;
const WHITE = 0xffffff;
const ACROSS = vec(1, 0, 0);
const THIGH = 0.45;
const SHIN = 0.45;
const ARM = 0.3;
const FOREARM = 0.29;

/** How far a completely rounded back turns the shoulders forward, and the part of the back that bends. */
const CURL = 1.05;
const SPINE = 0.44;
/** Moves a point of the upright upper body to where a completely rounded back has it. Returns how far it turned. */
function rounded(p: Vec): number {
  const turn = (Math.min(SPINE, Math.max(0, p.y)) / SPINE) * CURL;
  const [sin, cos, r, above] = [Math.sin(turn), Math.cos(turn), SPINE / CURL, p.y - Math.min(SPINE, Math.max(0, p.y))];
  p.set(p.x, r * sin + above * cos - p.z * sin, r * (1 - cos) + above * sin + p.z * cos);
  return turn;
}
/** Lets a part of the upper body follow the back: its second shape is the rounded one. */
function supple(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const { position, normal } = geometry.attributes;
  const [places, normals] = [position.clone(), normal.clone()] as THREE.BufferAttribute[];
  const [p, n] = [vec(), vec()];
  for (let i = 0; i < position.count; i++) {
    const turn = rounded(p.fromBufferAttribute(position, i));
    places.setXYZ(i, p.x, p.y, p.z);
    n.fromBufferAttribute(normal, i).applyAxisAngle(ACROSS, turn);
    normals.setXYZ(i, n.x, n.y, n.z);
  }
  geometry.morphAttributes = { position: [places], normal: [normals] };
  return geometry;
}

/** More rings between the given ones, so that the back bends without corners. */
const smooth = (line: THREE.Vector2[]): THREE.Vector2[] =>
  line.flatMap((p, i) => {
    const next = line[i + 1];
    const steps = next ? Math.max(1, Math.round(Math.abs(next.y - p.y) / 0.035)) : 1;
    return Array.from({ length: steps }, (_, k) => (next ? p.clone().lerp(next, k / steps) : p.clone()));
  });

/** Body from the hips (0) to the neck, wider than deep, with a hem, a zipper, a collar and seams. */
function torso(): THREE.BufferGeometry {
  // The hem is open at the bottom, and the seat of the trousers fills it.
  const line = [[0.0, -0.02], [0.15, -0.03], [0.166, -0.1], [0.178, -0.1], [0.18, -0.04], [0.16, 0.08], [0.166, 0.2], [0.188, 0.34], [0.182, 0.42], [0.13, 0.49], [0.078, 0.53], [0.08, 0.575], [0.0, 0.575]].map(([r, y]) => new THREE.Vector2(r, y));
  const body = painted(new THREE.LatheGeometry(smooth(line), 22).scale(1.06, 1, 0.74), WHITE);
  const { position, color } = body.attributes;
  for (let i = 0; i < position.count; i++) {
    // Darker shoulders and a lighter band, like on real ski jackets.
    const y = position.getY(i);
    const shade = y > 0.36 ? 0.55 : y < -0.035 ? 0.62 : 1;
    color.setXYZ(i, shade, shade, shade);
  }
  return merged(
    body, ...Array.from({ length: 12 }, (_, i) => box(0.012, 0.047, 0.01, 0, -0.018 + i * 0.045, 0.131, 0x555b66)), ...[-1, 1].map(x => box(0.008, 0.11, 0.008, x * 0.1, 0.06, 0.112, 0x555b66)),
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
/** A boot with its buckles, standing on a binding. The plastic is white here and gets its color later. */
const boot = (): THREE.BufferGeometry => {
  const lower = soft(0.102, 0.088, 0.292, 0, 0.096, 0.03, WHITE, 0.42);
  const cuff = painted(new THREE.CylinderGeometry(0.07, 0.059, 0.2, 16).scale(1, 1, 1.12).rotateX(0.24).translate(0, 0.232, 0.006), 0xd9d9d9);
  return merged(
    lower, cuff,
    // Soles, with the edges that the binding holds.
    soft(0.07, 0.022, 0.32, 0, 0.055, 0.03, 0x24262c), box(0.066, 0.018, 0.02, 0, 0.066, 0.198, 0x24262c), box(0.066, 0.018, 0.02, 0, 0.066, -0.134, 0x24262c),
    // The tongue and the liner that looks out at the top.
    soft(0.062, 0.19, 0.05, 0, 0.21, 0.07, 0x8d8d8d, 0.45).rotateX(0.1), painted(new THREE.CylinderGeometry(0.066, 0.066, 0.045, 14).scale(1, 1, 1.1).translate(0, 0.335, 0.03), DARK),
    painted(new THREE.CylinderGeometry(0.0735, 0.0725, 0.028, 16, 1, true).scale(1, 1, 1.12).rotateX(0.24).translate(0, 0.3, 0.022), 0x24262c),
    ...[[0.105, 0.125], [0.13, 0.085], [0.2, 0.068], [0.262, 0.084]].flatMap(([y, z]) => [
      box(0.112, 0.013, 0.026, 0, y, z, 0xb4bcc9), ...[-1, 1].map(x => soft(0.014, 0.02, 0.05, x * 0.056, y, z - 0.022, 0xe6eaf0)),
    ]),
  );
};

type Section = [z: number, half: number, up: number, thick: number];
/** The body of a ski or board from cross sections, with beveled edges. Its top carries the picture. */
function plank(sections: Section[], widest: number): THREE.BufferGeometry {
  const position: number[] = [];
  const color: number[] = [];
  const uv: number[] = [];
  const [first, last] = [sections[0][0], sections[sections.length - 1][0]];
  const around = ([z, half, up, thick]: Section) => [[half, 0], [half, thick * 0.55], [half * 0.88, thick], [-half * 0.88, thick], [-half, thick * 0.55], [-half, 0]].map(([x, y]) => [x, up + y, z]);
  for (let i = 1; i < sections.length; i++) {
    const [a, b] = [around(sections[i - 1]), around(sections[i])];
    for (let k = 0; k < 6; k++) {
      const n = (k + 1) % 6;
      const shade = k === 2 ? 1 : k === 1 || k === 3 ? 0.92 : k === 5 ? 0.14 : 0.3;
      for (const [x, y, z] of [a[k], a[n], b[k], b[k], a[n], b[n]]) {
        position.push(x, y, z);
        color.push(shade, shade, shade);
        // Seen from behind, the left side is +x.
        uv.push(0.5 - (x / widest) * 0.48, (z - first) / (last - first));
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}
/** Meters that the model of a ski is long. */
const SKI = 1.75;
/** Round at the front, a narrow waist, thick under the boot, and a flat tail that only just lifts. */
const ski = () =>
  plank([
    [-0.81, 0.03, 0.022, 0.006], [-0.8, 0.043, 0.018, 0.007], [-0.77, 0.049, 0.006, 0.008], [-0.6, 0.0465, 0, 0.011], [-0.42, 0.0415, 0, 0.015], [-0.2, 0.0365, 0, 0.02], [0.05, 0.034, 0, 0.022], [0.28, 0.0365, 0, 0.019], [0.48, 0.0425, 0, 0.014],
    [0.66, 0.0515, 0, 0.01], [0.74, 0.0555, 0.004, 0.009], [0.79, 0.0565, 0.014, 0.008], [0.84, 0.054, 0.032, 0.008], [0.88, 0.047, 0.055, 0.007], [0.91, 0.036, 0.077, 0.007], [0.93, 0.021, 0.093, 0.006], [0.938, 0.006, 0.1, 0.005],
  ], 0.0565);
const board = () =>
  plank([
    [-0.79, 0.02, 0.085, 0.009], [-0.785, 0.06, 0.08, 0.009], [-0.765, 0.098, 0.062, 0.01], [-0.73, 0.127, 0.036, 0.01], [-0.68, 0.144, 0.013, 0.011], [-0.6, 0.149, 0, 0.012], [-0.4, 0.139, 0, 0.013], [-0.2, 0.129, 0, 0.014], [0, 0.126, 0, 0.014],
    [0.2, 0.129, 0, 0.014], [0.4, 0.139, 0, 0.013], [0.6, 0.149, 0, 0.012], [0.68, 0.144, 0.013, 0.011], [0.73, 0.127, 0.036, 0.01], [0.765, 0.098, 0.062, 0.01], [0.785, 0.06, 0.08, 0.009], [0.79, 0.02, 0.085, 0.009],
  ], 0.149);
/** What holds a boot on a ski: a plate, the toe with its two wings, the heel with its lever, and brakes. */
const binding = (): THREE.BufferGeometry =>
  merged(
    box(0.062, 0.016, 0.52, 0, 0.028, 0.03, 0x2a2c33), box(0.066, 0.005, 0.12, 0, 0.038, 0.24, 0x9aa1ad), box(0.066, 0.005, 0.17, 0, 0.038, -0.19, 0x9aa1ad),
    soft(0.058, 0.044, 0.075, 0, 0.062, 0.252, 0xd22630, 0.35), soft(0.04, 0.02, 0.03, 0, 0.088, 0.256, 0x24262c), ...[-1, 1].map(x => soft(0.018, 0.026, 0.05, x * 0.036, 0.068, 0.206, 0x24262c)),
    soft(0.06, 0.07, 0.085, 0, 0.074, -0.19, 0xd22630, 0.35), soft(0.042, 0.02, 0.1, 0, 0.112, -0.215, 0x24262c).rotateX(-0.08), box(0.05, 0.02, 0.03, 0, 0.098, -0.15, 0x24262c),
    ...[-1, 1].map(x => bone([x * 0.047, 0.045, -0.1], [x * 0.056, 0.062, -0.245], 0.0045, 0.0045, STEEL, 6)),
  );
/** A snowboard binding: base, high back and two straps. It sits across the board. */
const strapped = (): THREE.BufferGeometry =>
  merged(
    soft(0.13, 0.024, 0.25, 0, 0.026, 0.01, 0x24262c), soft(0.11, 0.21, 0.022, 0, 0.16, -0.128, 0x3a3d46, 0.45).rotateX(0.06),
    painted(new THREE.TorusGeometry(0.082, 0.012, 6, 16, Math.PI).scale(0.86, 1.05, 2.1).rotateX(0.5).translate(0, 0.075, 0.075), 0x24262c), painted(new THREE.TorusGeometry(0.066, 0.01, 6, 16, Math.PI).scale(0.95, 0.9, 2).translate(0, 0.06, 0.15), 0x24262c),
    soft(0.022, 0.026, 0.05, 0.078, 0.1, 0.09, STEEL), soft(0.02, 0.022, 0.04, 0.068, 0.08, 0.15, STEEL),
  );
/** A pole from the hand (0) down to -1.12: a shaped grip with its strap, a shaft and a basket. */
const pole = (): THREE.BufferGeometry =>
  merged(
    bone([0, 0.055, 0], [0, -0.1, 0], 0.0165, 0.0135, DARK, 10), ball(0.0205, 0, 0.056, 0, DARK, 10), ...[-0.03, 0.0, 0.03].map(y => painted(new THREE.TorusGeometry(0.0165, 0.0035, 5, 10).rotateX(Math.PI / 2).translate(0, y - 0.03, 0), 0x3a3f4e)),
    bone([0, -0.1, 0], [0, -0.42, 0], 0.0095, 0.009, WHITE, 9), bone([0, -0.42, 0], [0, -0.5, 0], 0.0092, 0.009, 0x24262c, 9), bone([0, -0.5, 0], [0, -1.04, 0], 0.009, 0.0065, WHITE, 9), bone([0, -1.04, 0], [0, -1.13, 0], 0.0055, 0.003, STEEL, 6),
    painted(new THREE.CylinderGeometry(0.012, 0.04, 0.016, 12).translate(0, -1.055, 0), DARK), painted(new THREE.TorusGeometry(0.036, 0.0045, 5, 12, Math.PI * 1.4).scale(0.6, 1.3, 1).rotateY(Math.PI / 2).translate(0, 0.01, -0.03), DARK),
  );
/** A closed hand in a padded glove. It points along +y, away from the elbow. */
const glove = (): THREE.BufferGeometry =>
  merged(
    painted(new THREE.CylinderGeometry(0.047, 0.058, 0.085, 14).translate(0, -0.075, 0), WHITE), painted(new THREE.TorusGeometry(0.05, 0.007, 6, 16).rotateX(Math.PI / 2).translate(0, -0.04, 0), 0x777777),
    soft(0.088, 0.09, 0.092, 0, 0.012, 0, WHITE, 0.42), ...[-0.03, -0.01, 0.01, 0.03].map(x => soft(0.0185, 0.05, 0.03, x, 0.026, 0.045, 0xc4c4c4, 0.45)), soft(0.026, 0.055, 0.03, 0.046, 0.0, 0.03, 0xc4c4c4, 0.45),
  );
/** Where a name is printed: the back of the strap of the goggles, the back of the helmet, and the shoulders of the jacket. */
const strap = () => new THREE.CylinderGeometry(0.1425, 0.1425, 0.036, 14, 1, true, Math.PI - 0.88, 1.76).scale(0.94, 1, 1.1).rotateX(-0.08).translate(0, 0.03, -0.006);
const crest = () => new THREE.SphereGeometry(0.1335, 14, 4, Math.PI * 1.5 - 0.72, 1.44, 0.93, 0.27).scale(0.94, 1, 1.1).rotateX(-0.16).translate(0, 0.02, -0.008);
const logo = () => new THREE.CylinderGeometry(0.1875, 0.1885, 0.042, 12, 1, true, Math.PI - 0.72, 1.44).scale(1.06, 1, 0.74).translate(0, 0.395, 0);
/** What racers wear over everything else. */
const bib = () => new THREE.LatheGeometry([[0.178, 0.03], [0.176, 0.12], [0.183, 0.21], [0.197, 0.3], [0.2, 0.375], [0.186, 0.44]].map(([r, y]) => new THREE.Vector2(r, y)), 26).scale(1.06, 1, 0.76);

/** Sleeves and trouser legs, with a darker seam at the sides and folds near the joints. */
const stick = (): THREE.BufferGeometry => {
  const tube = painted(new THREE.CylinderGeometry(0.82, 1, 1, 16, 5, true).translate(0, 0.5, 0), WHITE);
  const { position, color } = tube.attributes;
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const fold = 1 + Math.sin(y * 13 + Math.atan2(x, z)) * 0.035;
    position.setXYZ(i, x * fold, y, z * fold);
    const shade = Math.abs(x) > 0.75 * Math.hypot(x, z) ? 0.72 : 1;
    color.setXYZ(i, shade, shade, shade);
  }
  return tube;
};
const joint = (): THREE.BufferGeometry => painted(new THREE.SphereGeometry(1, 12, 9), WHITE);

const fabric = () => grained(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }), { name: 'suit', look: 'thing', amount: 0.35 });
const hard = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.05, side: THREE.DoubleSide });

/** How many of each part one person has. */
const PARTS = { stick: 8, joint: 9, torso: 1, helmet: 1, face: 1, boot: 2, glove: 2, ski: 2, binding: 2, board: 1, strapped: 2, pole: 2, strap: 1, crest: 1, logo: 1, bib: 1 };
type Part = keyof typeof PARTS;
type Stuff = 'cloth' | 'shell' | 'skis' | 'boards' | 'labels' | 'bibs';
const SHAPES: Record<Part, [() => THREE.BufferGeometry, Stuff]> = {
  stick: [stick, 'cloth'], joint: [joint, 'cloth'], torso: [() => supple(torso()), 'cloth'], glove: [glove, 'cloth'], helmet: [helmet, 'shell'], face: [face, 'shell'], boot: [boot, 'shell'], binding: [binding, 'shell'], strapped: [strapped, 'shell'], pole: [pole, 'shell'],
  ski: [ski, 'skis'], board: [board, 'boards'], strap: [strap, 'labels'], crest: [crest, 'labels'], logo: [() => supple(logo()), 'labels'], bib: [() => supple(bib()), 'bibs'],
};
const stuffs = (): Record<Stuff, THREE.Material> => {
  const { skis, boards, labels, bibs } = prints();
  const glossy = { vertexColors: true, roughness: 0.24, metalness: 0.05, side: THREE.DoubleSide };
  return {
    cloth: fabric(), shell: hard(), skis: chooses(skis, SKIS.length, 'x', glossy), boards: chooses(boards, BOARDS.length, 'x', glossy),
    labels: chooses(labels, LABELS.rows, 'y', { roughness: 0.7, alphaTest: 0.35 }), bibs: chooses(bibs, BIBS, 'y', { roughness: 0.75, side: THREE.DoubleSide }),
  };
};
const GLOVE = new THREE.Color(0x2a2f3f);
const PLAIN = new THREE.Color(WHITE);
const UP = vec(0, 1, 0);
/** Carries how rounded a back is to three, which only takes it from a mesh. */
const WEIGHTS = new THREE.Mesh();
WEIGHTS.morphTargetInfluences = [0];

/** Skiers and snowboarders with real joints, for looking at them from close by. Every frame: `begin`, `add` for each, `end`. */
export class Riders {
  readonly meshes: THREE.InstancedMesh[];
  /** Ghosts are drawn twice: first only how deep they are, so nobody looks into them. */
  private readonly under: THREE.InstancedMesh[] = [];
  private readonly veil: THREE.MeshLambertMaterial | null = null;
  private readonly parts: Record<Part, THREE.InstancedMesh>;
  private people = 0;
  private root = new THREE.Matrix4();
  private readonly local = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();
  private readonly size = vec();

  /** With a `tint` they are see-through, in one color. */
  constructor(
    private readonly most: number,
    tint?: number,
  ) {
    const ghost = tint !== undefined;
    if (ghost) this.veil = new THREE.MeshLambertMaterial({ color: tint, emissive: tint, emissiveIntensity: 0.45, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
    const materials = ghost ? null : stuffs();
    this.parts = Object.fromEntries(
      Object.entries(SHAPES).map(([name, [shape, stuff]]) => {
        const geometry = shape();
        const count = PARTS[name as Part] * most;
        if (stuff !== 'cloth' && stuff !== 'shell') geometry.setAttribute('design', new THREE.InstancedBufferAttribute(new Float32Array(count), 1));
        const mesh = new THREE.InstancedMesh(geometry, materials?.[stuff] ?? this.veil!, count);
        mesh.frustumCulled = false;
        mesh.castShadow = !ghost && stuff !== 'labels' && stuff !== 'bibs';
        mesh.receiveShadow = !ghost;
        mesh.renderOrder = ghost ? 6 : 0;
        mesh.setColorAt(0, PLAIN);
        if (geometry.morphAttributes.position) mesh.setMorphAt(0, WEIGHTS);
        mesh.count = 0;
        return [name, mesh];
      }),
    ) as unknown as Record<Part, THREE.InstancedMesh>;
    this.meshes = Object.values(this.parts);
    if (!ghost) return;
    const deep = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    this.under = this.meshes.map(mesh => {
      const twin = new THREE.InstancedMesh(mesh.geometry, deep, 1);
      twin.instanceMatrix = mesh.instanceMatrix;
      twin.morphTexture = mesh.morphTexture;
      twin.frustumCulled = false;
      twin.renderOrder = 5.5;
      return twin;
    });
    // Drawn together with the see-through things, after everything solid.
    deep.transparent = true;
  }

  /** Everything to put into the picture. */
  get all(): THREE.InstancedMesh[] {
    return [...this.meshes, ...this.under];
  }
  /** Whether there is no room for anybody else. */
  get full(): boolean {
    return this.people >= this.most;
  }
  /** How well a ghost can be seen, 0 to 1. */
  set shown(part: number) {
    if (this.veil) this.veil.opacity = part;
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
  /** Something with a brand on it. */
  private print(part: Part, at: Vec, turn: THREE.Quaternion, design: number, long = 1): void {
    // Nothing is printed on a ghost.
    if (this.veil && part !== 'ski' && part !== 'board') return;
    const { design: designs } = this.parts[part].geometry.attributes as Record<string, THREE.BufferAttribute>;
    designs.setX(this.parts[part].count, design);
    this.put(part, at, turn, PLAIN, 1, 1, long);
  }
  /** How rounded the back is for the part that was put last, 0 to 1. */
  private round(part: Part, curl: number): void {
    const mesh = this.parts[part];
    if (!mesh.count) return;
    WEIGHTS.morphTargetInfluences![0] = curl;
    mesh.setMorphAt(mesh.count - 1, WEIGHTS);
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
  add(root: THREE.Matrix4, { gear, low, lean, wedge = 0, air = 0, time = 0, stroke = 0, poling = 0, push, flail = 0, fall = 0, legs, lost, grab = 0, sit = 0, cheer = 0 }: Stance, clothes: Clothes): void {
    if (this.people >= this.most) return;
    this.people++;
    this.root.copy(root);
    const { jacket, trousers } = clothes;
    const { phase, count, wind, tips } = push ?? { phase: 2, count: 0, wind: 0, tips: 0 };
    // Up on the toes with the arms in front, then folded over the poles.
    low += (0.12 + stroke * 0.5 + wind * 0.45 - low) * poling;
    const fold = (0.24 + stroke * 0.2 + wind * 0.06) * poling;
    const swing = Math.sin(Math.min(1, phase / 2) * Math.PI) * poling;
    // The first push throws both heels up behind the racer; after that one leg after the other pushes, like skating.
    const hop = count === 1 ? Math.sin(Math.min(1, phase / 1.5) * Math.PI) * poling : 0;
    const skate = count > 1 ? swing : 0;
    const kicker = count % 2 ? 1 : -1;
    // To the right is -x for someone who faces +z.
    const [sin, cos] = [Math.sin(lean), Math.cos(lean)];
    const onBoard = gear === 'board';
    const breath = Math.sin(time * 5.2) * 0.012 * (1 - low);
    const high = 0.92 - low * (onBoard ? 0.4 : 0.36) - Math.abs(lean) * 0.14 - air * 0.16 - grab * 0.2 + breath + cheer * Math.abs(Math.sin(time * 5.5)) * 0.05;
    // On a board everything is turned sideways: the feet are along it, and the chest looks across.
    const spin = onBoard ? 1.12 * (1 - sit * 0.75) : 0;
    const around = new THREE.Quaternion().setFromAxisAngle(UP, spin);
    const side = vec(1, 0, 0).applyQuaternion(around);
    const front = vec(0, 0, 1).applyQuaternion(around);
    const tilt = new THREE.Quaternion().setFromAxisAngle(vec(0, 0, 1), lean);

    const feet = [-1, 1].map(s => {
      if (onBoard) return vec(0, 0.02, s * 0.26 + sit * 0.36).applyQuaternion(tilt);
      // The inner ski is a bit ahead, and the inner leg is bent more.
      const apart = 0.13 + low * 0.03 + Math.abs(lean) * 0.07 + wedge * 0.17;
      const foot = vec(s * apart, 0, -s * lean * 0.16);
      foot.y = Math.max(0, -s * sin * apart * 0.2) + hop * 0.12;
      foot.z -= hop * 0.24;
      if (sit) foot.lerp(vec(s * 0.13, 0.05 + Math.sin(time * 1.3 + s) * 0.015, 0.36), sit);
      if (s === kicker) foot.add(vec(s * 0.24 * skate, 0.09 * skate * Math.min(1, phase), -0.26 * skate));
      return foot;
    });
    const hip = vec(-sin * high * 0.86, 0.1 + cos * high, 0).addScaledVector(front, (onBoard ? -0.09 - low * 0.15 : -0.12 - low * 0.18) + hop * 0.12);
    hip.x -= kicker * skate * 0.07;
    if (sit) hip.lerp(vec(0, 0.55, -0.1), sit);
    // The upper body stays more upright than the legs, and looks downhill. Folding forward is shared: the hips tip a part of it, and the back rounds for the rest.
    const upright = (1 - cheer * 0.95) * (1 - sit * 0.9);
    const bend = (0.42 + low * 0.74 - air * 0.12 + fold + grab * 0.3) * upright;
    const tip = (onBoard ? 0.14 + low * 0.36 + grab * 0.25 : 0.2 + low * 0.5 + fold * 0.7 + grab * 0.2) * upright;
    const curl = Math.min(1, Math.max(0, ((onBoard ? 0.2 : 0.24) + low * (onBoard ? 0.5 : 0.54) - air * 0.1 + fold * 0.3 + grab * 0.3) * upright + sit * 0.15));
    const facing = new THREE.Quaternion().setFromAxisAngle(vec(0, 0, 1), lean * 0.42).multiply(new THREE.Quaternion().setFromAxisAngle(UP, spin + lean * 0.22));
    const tipped = (angle: number) => facing.clone().multiply(new THREE.Quaternion().setFromAxisAngle(ACROSS, angle));
    const body = tipped(tip);
    /** A place on the upper body, which follows the back. */
    const on = (x: number, y: number, z: number) => {
      const bent = vec(x, y, z);
      rounded(bent);
      return vec(x, y, z).lerp(bent, curl).applyQuaternion(body).add(hip);
    };
    /** Hands are held out from the shoulders. */
    const held = tipped(bend);
    const chest = on(0, 0.42, 0);
    const reach = (x: number, y: number, z: number) => vec(x, y - 0.42, z).applyQuaternion(held).add(chest);

    [-1, 1].forEach((s, i) => {
      const foot = feet[i];
      const edge = new THREE.Quaternion().setFromAxisAngle(vec(0, 0, 1), lean * 1.05);
      const yaw = new THREE.Quaternion().setFromAxisAngle(UP, onBoard ? Math.PI / 2 - s * 0.16 : -s * wedge * 0.3 + (s === kicker ? s * skate * 0.42 : 0));
      const stand = edge.clone().multiply(yaw);
      if (hop > 0) stand.multiply(new THREE.Quaternion().setFromAxisAngle(vec(1, 0, 0), hop * 0.13));
      if (legs) {
        foot.lerp(legs.at.clone().add(onBoard ? foot : vec(s * 0.15, 0, 0)), legs.set);
        stand.slerp(legs.turn.clone().multiply(yaw), legs.set);
      }
      // Each leg goes its own way.
      const wild = (n: number) => Math.sin(fall * (23 + n * 5) + s * (1.3 + n) + n * 2.1) * flail;
      if (flail > 0 && !onBoard) {
        foot.add(vec(s * (0.08 * flail + wild(1) * 0.08), Math.abs(wild(2)) * 0.13, wild(3) * 0.2));
        stand.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(wild(4) * 0.35, wild(5) * 0.5, wild(6) * 0.3)));
      }
      this.put('boot', foot, stand, clothes.boot);
      if (onBoard) this.put('strapped', foot, stand, PLAIN);
      else if (!lost?.[i] && !cheer) {
        this.print('ski', foot, stand, clothes.ski, (clothes.long ?? 1.72) / SKI);
        this.put('binding', foot, stand, PLAIN);
      }
      const ankle = vec(0, 0.32, onBoard ? 0.01 : 0.03).applyQuaternion(stand).add(foot);
      // Sideways on a board, the front foot belongs to the other side of the body.
      const socket = on((onBoard ? -s : s) * 0.082, -0.075, 0);
      const knee = between(socket, ankle, THIGH, SHIN - 0.13, front.clone().addScaledVector(onBoard ? vec(0, 0, 1) : side, s * (onBoard ? 0.3 : 0.12 - wedge * 0.5)).addScaledVector(UP, onBoard ? sit * 3 : 0));
      this.limb(socket, knee, 0.1, trousers);
      this.knob(socket, 0.1, trousers);
      this.limb(knee, ankle, 0.078, trousers);
      this.knob(knee, 0.077, trousers);

      const shoulder = on(s * 0.2, 0.42, 0);
      const wave = Math.sin(time * 3.1 + s) * 0.02;
      const hand = onBoard
        // Arms out for balance.
        ? reach(s * (0.52 + air * 0.12), 0.24 + s * lean * 0.18 + wave + air * 0.18, 0.16 + low * 0.1)
        : reach(s * (0.42 - low * 0.32 + air * 0.2), 0.2 + low * 0.4 + wave + air * 0.12 - s * lean * 0.06, 0.4 + low * 0.03 - air * 0.12);
      if (flail > 0) hand.lerp(reach(s * (0.5 + wild(7) * 0.18), 0.42 + wild(8) * 0.4, 0.12 + wild(9) * 0.4), flail);
      if (sit > 0) hand.lerp(vec(s * 0.17, 0.72, 0.24), sit);
      // One hand reaches for the edge, the other goes up and back.
      if (grab > 0) hand.lerp(s === 1 ? (onBoard ? vec(0, 0.06, 0).addScaledVector(front, 0.16) : feet[1].clone().add(vec(0.05, 0.1, 0.24))) : reach(-0.55, 0.62, -0.25), grab);
      if (cheer > 0) hand.lerp(reach(s * 0.3, 0.98 + Math.sin(time * 5.5 + s * 0.6) * 0.05, 0.06), cheer);
      if (poling > 0) {
        // Forward and high, down past the knees, and out behind the hips.
        hand.lerp(vec(s * (0.27 + stroke * 0.07), 1.14 - wind * 0.16 + hop * 0.1 - 0.5 * Math.min(1, stroke * 1.5) + stroke * 0.06, 0.52 - stroke * 0.92).add(vec(hip.x, 0, 0)), poling);
        const arm = hand.clone().sub(shoulder);
        if (arm.length() > ARM + FOREARM - 0.01) hand.copy(shoulder).addScaledVector(arm.normalize(), ARM + FOREARM - 0.01);
      }
      const elbow = between(shoulder, hand, ARM, FOREARM, vec(s * 0.7, -0.8, -0.35).applyQuaternion(held));
      this.limb(shoulder, elbow, 0.08, jacket);
      this.limb(elbow, hand, 0.066, jacket);
      this.knob(shoulder, 0.081, jacket);
      this.knob(elbow, 0.067, jacket);
      this.put('glove', hand, this.turn.setFromUnitVectors(UP, hand.clone().sub(elbow).normalize()), GLOVE);
      if (onBoard || cheer) return;
      // Poles trail behind, and lie under the arms in a tuck.
      const down = vec(s * (0.16 - low * 0.06), -0.78 + low * 0.66, -0.55 - low * 0.5).normalize();
      if (sit > 0) down.lerp(vec(s * 0.12, -0.6, 0.8).normalize(), sit).normalize();
      if (flail > 0) down.lerp(vec(s * 0.8 + wild(10) * 0.5, -0.45 + wild(11) * 0.6, wild(12) * 0.8).normalize(), flail * 0.8).normalize();
      if (poling > 0) {
        // The tips stay in the snow while the body moves past them, trail behind, and swing back to the front.
        const planted = vec(s * 0.36, 0, Math.max(tips, hand.z - 1.02)).sub(hand).normalize();
        const back = Math.min(1, Math.max(0, phase - 1) * 1.15);
        if (count > 0 && back > 0) planted.lerp(vec(s * 0.12, -1, -0.5 + back * 0.68).normalize(), back).normalize();
        down.lerp(planted, poling).normalize();
      }
      this.put('pole', hand, this.turn.setFromUnitVectors(UP, down.negate()), clothes.pole);
    });
    if (onBoard) {
      const [a, b] = feet;
      const flat = legs ? tilt.clone().slerp(legs.turn, legs.set) : tilt;
      this.print('board', a.clone().add(b).multiplyScalar(0.5).add(vec(0, -0.02, 0).applyQuaternion(flat)), flat, clothes.board);
    }
    // The seat goes over into both thighs.
    this.put('joint', on(0, -0.082, -0.004), body, trousers, 0.166, 0.1, 0.12);
    this.put('torso', hip, body, jacket);
    this.round('torso', curl);
    if (clothes.bib === undefined) this.print('logo', hip, body, LABELS.jackets + clothes.maker);
    else this.print('bib', hip, body, clothes.bib);
    this.round(clothes.bib === undefined ? 'logo' : 'bib', curl);
    // The eyes stay on the way down, so the neck bends back when the shoulders point to the ground.
    const head = on(0, 0.665 - low * 0.03, 0.035 - low * 0.09);
    const look = new THREE.Quaternion().setFromAxisAngle(vec(0, 0, 1), lean * 0.22).multiply(new THREE.Quaternion().setFromAxisAngle(UP, spin * 0.2 - lean * 0.4)).multiply(new THREE.Quaternion().setFromAxisAngle(vec(1, 0, 0), 0.1 + low * 0.16));
    this.put('face', head, look, PLAIN);
    this.put('helmet', head, look, clothes.helmet);
    this.print('strap', head, look, LABELS.goggles + clothes.goggles);
    this.print('crest', head, look, LABELS.helmets + clothes.shell);
  }

  /** A ski that came off, with its binding. */
  ski(root: THREE.Matrix4, clothes: Clothes): void {
    this.root.copy(root);
    this.print('ski', vec(0, 0, 0), new THREE.Quaternion(), clothes.ski, (clothes.long ?? 1.72) / SKI);
    this.put('binding', vec(0, 0, 0), new THREE.Quaternion(), PLAIN);
  }

  end(): void {
    this.under.forEach((twin, i) => {
      twin.count = this.meshes[i].count;
      twin.visible = twin.count > 0;
    });
    for (const mesh of this.meshes) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      if (mesh.morphTexture) mesh.morphTexture.needsUpdate = true;
      const { design } = mesh.geometry.attributes as Record<string, THREE.BufferAttribute | undefined>;
      for (const values of [mesh.instanceMatrix, mesh.instanceColor!, ...(design ? [design] : [])]) {
        values.clearUpdateRanges();
        values.addUpdateRange(0, mesh.count * values.itemSize);
        values.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    for (const mesh of this.all) {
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
  boot: HARD[(id * 5 + 2 + Math.floor(id / 8)) % HARD.length],
  pole: HARD[(id * 7 + 1) % HARD.length],
  ski: (id * 3 + Math.floor(id / 8)) % SKIS.length,
  board: (id + Math.floor(id / 4)) % BOARDS.length,
  goggles: (id * 3 + 1) % GOGGLES.length,
  shell: (id + 2) % HELMETS.length,
  maker: (id * 5 + 3) % MAKERS.length,
});
/** What the player wears, with the equipment they chose. */
export const player = (more: Pick<Clothes, 'ski' | 'board' | 'bib' | 'long'>): Clothes => ({
  jacket: new THREE.Color(0xf4511e), trousers: new THREE.Color(0x1f2a44), helmet: new THREE.Color(0xf7f9fc), boot: new THREE.Color(0xe9ecf2), pole: new THREE.Color(0xf4511e), goggles: 0, shell: 0, maker: 1, ...more,
});
