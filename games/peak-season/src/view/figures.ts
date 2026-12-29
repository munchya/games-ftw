import * as THREE from 'three';
import { grained } from './grain';
import { ball, bone, box, coarse, FAR, merged, painted, soft } from './world';

type Geometry = THREE.BufferGeometry;
type Joint = [number, number, number];

const SKIN = 0xeab98f;
const DARK = 0x1a1f2e;
const POLE = 0xa3acbb;
const WHITE = 0xffffff;
/** Shades of the color each person wears. */
const PANEL = 0xc4c8d0;
const SEAM = 0x6d7280;

/** Where the joints are, seen from the side: up and forward. Arms also have a distance from the middle. */
interface Pose {
  feet: [number, number];
  knee: [number, number];
  hip: [number, number];
  neck: [number, number];
  /** How far the head reaches forward. */
  head: number;
  elbow: Joint;
  hand: Joint;
  /** Where the tips of the poles are, or null without poles. */
  tip: Joint | null;
  /** Distance between the feet. */
  stance: number;
  /** How far the head is turned to the left. */
  look?: number;
}

/** What they have on their feet. */
type Kit = 'skis' | 'board' | 'nothing';

/** Bent knees, body forward, hands in front: ready for the next turn. */
const SKIING: Pose = { feet: [0.012, 0], knee: [0.031, 0.014], hip: [0.049, -0.009], neck: [0.08, 0.013], head: 0.006, elbow: [0.03, 0.061, 0.004], hand: [0.029, 0.052, 0.027], tip: [0.037, 0.012, -0.03], stance: 0.0115 };
/** Waiting for the lift, or walking up. */
const STANDING: Pose = { feet: [0.012, 0], knee: [0.032, 0.004], hip: [0.053, -0.001], neck: [0.088, 0.001], head: 0.003, elbow: [0.027, 0.066, -0.004], hand: [0.03, 0.054, 0.015], tip: [0.034, 0.003, 0.021], stance: 0.0105 };
/** Low and fast, with the poles under the arms. */
const TUCKED: Pose = { feet: [0.012, 0], knee: [0.03, 0.018], hip: [0.041, -0.014], neck: [0.056, 0.019], head: 0.011, elbow: [0.018, 0.04, 0.016], hand: [0.008, 0.045, 0.036], tip: [0.024, 0.036, -0.036], stance: 0.0125 };
/** On a chair. 0 is the seat. */
const SITTING: Pose = { feet: [-0.026, 0.026], knee: [0.007, 0.022], hip: [0.009, -0.009], neck: [0.044, -0.014], head: 0.003, elbow: [0.02, 0.023, 0.002], hand: [0.012, 0.022, 0.022], tip: null, stance: 0.0095 };

/** On a snowboard they stand sideways, feet apart, arms out for balance, and look over the shoulder. */
const BOARDING: Pose = { feet: [0.012, 0], knee: [0.029, 0.013], hip: [0.045, -0.01], neck: [0.077, 0.006], head: 0.004, elbow: [0.034, 0.062, 0.004], hand: [0.047, 0.053, 0.01], tip: null, stance: 0.019, look: 1.15 };
/** The same, but upright: in the queue and on a button lift. */
const WAITING: Pose = { feet: [0.012, 0], knee: [0.032, 0.005], hip: [0.052, -0.002], neck: [0.087, 0.001], head: 0.003, elbow: [0.027, 0.066, -0.002], hand: [0.03, 0.053, 0.012], tip: null, stance: 0.017, look: 1 };

/** A snowboard lying flat, its nose toward +x: round, turned-up ends and a stripe. */
function snowboard(y: number): Geometry {
  const ends = [-1, 1].map(x => painted(new THREE.CylinderGeometry(0.0098, 0.0098, 0.0028, 10).rotateZ(x * 0.38).translate(x * 0.049, y + 0.0026, 0), WHITE));
  return merged(box(0.092, 0.0028, 0.0184, 0, y, 0, WHITE), ...ends, box(0.024, 0.003, 0.0187, 0, y + 0.0002, 0, SEAM), box(0.07, 0.003, 0.003, 0, y + 0.0003, 0, PANEL));
}

interface Figure {
  /** These three take a color of their own for each person. */
  jacket: Geometry;
  trousers: Geometry;
  gear: Geometry;
  /** Face, goggles, gloves, boots and poles. */
  rest: Geometry;
}

function figure({ feet, knee, hip, neck, head, elbow, hand, tip, stance, look = 0 }: Pose, kit: Kit = 'skis'): Figure {
  const at = ([y, z]: [number, number], x: number): Joint => [x, y, z];
  const part = (a: [number, number], b: [number, number], f: number): [number, number] => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  const sides = [-1, 1];
  const [chest, waist] = [part(hip, neck, 0.72), part(hip, neck, 0.22)];
  const [hy, hz] = [neck[0] + 0.0165, neck[1] + head];

  /** Turns a part of the head to where they look. */
  const turned = (g: Geometry): Geometry => (look ? g.translate(0, 0, -hz).rotateY(look).translate(0, 0, hz) : g);

  // The body is wider than it is deep.
  const torso = [
    bone(at(part(hip, neck, -0.06), 0), at(waist, 0), 0.0135, 0.0128, PANEL, 10), bone(at(waist, 0), at(chest, 0), 0.0128, 0.0152, WHITE, 10),
    bone(at(chest, 0), at(part(hip, neck, 0.98), 0), 0.0152, 0.0085, WHITE, 10),
  ].map(g => g.scale(1.22, 1, 1));
  const front = Math.atan2(neck[1] - hip[1], neck[0] - hip[0]);
  const [zy, zz] = part(hip, neck, 0.52);
  const jacket = merged(
    ...torso,
    bone(at(part(hip, neck, 0.95), 0), at(part(hip, neck, 1.12), 0), 0.0088, 0.0092, PANEL, 9),
    // Zipper, and pockets on both sides.
    painted(new THREE.BoxGeometry(0.0014, 0.03, 0.002).rotateX(front).translate(0, zy - Math.sin(front) * 0.0142, zz + Math.cos(front) * 0.0142), SEAM),
    ...sides.map(x => painted(new THREE.BoxGeometry(0.0062, 0.0012, 0.002).rotateX(front).translate(x * 0.0085, waist[0] + 0.002 - Math.sin(front) * 0.012, waist[1] + Math.cos(front) * 0.012), SEAM)),
    ...sides.flatMap(x => {
      const shoulder: Joint = [x * 0.0165, part(hip, neck, 0.86)[0], part(hip, neck, 0.86)[1]];
      const bend: Joint = [x * elbow[0], elbow[1], elbow[2]];
      const wrist: Joint = [x * hand[0], hand[1], hand[2]];
      return [ball(0.0068, ...shoulder, WHITE), bone(shoulder, bend, 0.0065, 0.0055, WHITE), ball(0.0055, ...bend, PANEL, 6), bone(bend, wrist, 0.0055, 0.0043, PANEL)];
    }),
  );

  const trousers = merged(
    ball(0.0128, 0, hip[0], hip[1], PANEL).scale(1.15, 1, 1),
    ...sides.flatMap(x => [
      bone(at(hip, x * stance * 0.75), at(knee, x * stance), 0.0088, 0.0072, WHITE), ball(0.0073, x * stance, knee[0], knee[1], PANEL, 7),
      bone(at(knee, x * stance), at([feet[0] + 0.006, feet[1]], x * stance), 0.0071, 0.0068, WHITE),
    ]),
  );

  const ski = feet[0] - 0.0105;
  const gear = merged(
    // Helmet with a rim, ear pads and vents.
    ...[painted(new THREE.SphereGeometry(0.0168, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56).rotateX(-0.22).translate(0, hy + 0.0025, hz - 0.0015), WHITE),
    painted(new THREE.TorusGeometry(0.0162, 0.0016, 5, 14).rotateX(Math.PI / 2 - 0.22).translate(0, hy + 0.001, hz - 0.001), PANEL),
    ...sides.flatMap(x => [ball(0.0055, x * 0.0137, hy - 0.004, hz - 0.002, PANEL, 6), box(0.0018, 0.002, 0.011, x * 0.005, hy + 0.0187, hz - 0.002, SEAM)])].map(turned),
    ...(kit === 'board' ? [snowboard(ski)] : []),
    // Skis with a waist, turned-up tips and a stripe.
    ...(kit !== 'skis' ? [] : sides).flatMap(x => [
      box(0.0082, 0.0026, 0.05, x * stance, ski, 0.004, WHITE), box(0.0094, 0.0026, 0.036, x * stance, ski, 0.045, WHITE), box(0.009, 0.0026, 0.028, x * stance, ski, -0.034, WHITE), box(0.0036, 0.0028, 0.03, x * stance, ski + 0.0003, 0.045, SEAM),
      painted(new THREE.BoxGeometry(0.0088, 0.0024, 0.013).rotateX(-0.42).translate(x * stance, ski + 0.0026, 0.0685), WHITE), painted(new THREE.BoxGeometry(0.0062, 0.0022, 0.007).rotateX(-0.75).translate(x * stance, ski + 0.0072, 0.077), PANEL),
    ]),
  );

  const [gy, gz] = [hy + 0.0005, hz + 0.0135];
  const rest = merged(
    ...[ball(0.0142, 0, hy, hz, SKIN, 10), ball(0.0026, 0, hy - 0.0045, hz + 0.0145, SKIN, 5),
    // Goggles: frame, mirrored glass and the band around the helmet.
    soft(0.0215, 0.0095, 0.006, 0, gy, gz, DARK, 0.45), soft(0.0185, 0.0068, 0.004, 0, gy, gz + 0.0022, 0xf0913a, 0.45), box(0.0085, 0.0062, 0.0042, 0.0042, gy, gz + 0.0023, 0x8a4fd0),
    painted(new THREE.TorusGeometry(0.0172, 0.0013, 5, 16).rotateX(Math.PI / 2 - 0.1).translate(0, hy + 0.0035, hz - 0.001), DARK)].map(turned),
    ...sides.flatMap(x => {
      const palm: Joint = [x * hand[0], hand[1], hand[2]];
      return [
        ball(0.0056, ...palm, DARK, 7), bone([palm[0], palm[1] + 0.001, palm[2] - 0.004], [palm[0], palm[1] + 0.001, palm[2] - 0.0065], 0.0056, 0.0056, 0x4a5268, 7),
        // Boots with buckles, and bindings.
        soft(0.0118, 0.013, 0.0145, x * stance, feet[0] + 0.004, feet[1] - 0.001, DARK), soft(0.0112, 0.008, 0.023, x * stance, feet[0] - 0.003, feet[1] + 0.003, DARK), box(0.0122, 0.0014, 0.006, x * stance, feet[0] + 0.006, feet[1] + 0.004, POLE), box(0.0116, 0.0014, 0.005, x * stance, feet[0], feet[1] + 0.01, POLE),
        ...(kit === 'skis' ? [box(0.0085, 0.004, 0.007, x * stance, feet[0] - 0.0075, feet[1] + 0.0165, 0xd8392b), box(0.0085, 0.005, 0.007, x * stance, feet[0] - 0.007, feet[1] - 0.012, 0xd8392b)] : []),
        // Snowboard bindings have a high back.
        ...(kit === 'board' ? [box(0.0125, 0.017, 0.0024, x * stance, feet[0] + 0.004, feet[1] - 0.0095, 0xd8392b), box(0.0135, 0.0024, 0.02, x * stance, feet[0] - 0.0078, feet[1] + 0.001, 0x3a4256)] : []),
      ];
    }),
    ...(tip ? sides.flatMap(x => {
      const [a, b] = [new THREE.Vector3(x * hand[0], hand[1], hand[2]), new THREE.Vector3(x * tip[0], tip[1], tip[2])];
      const [above, basket] = [a.clone().lerp(b, -0.14), a.clone().lerp(b, 0.92)];
      return [bone(above.toArray(), a.toArray(), 0.0021, 0.0019, DARK, 6), bone(a.toArray(), b.toArray(), 0.0013, 0.0009, POLE, 5), ball(0.0034, basket.x, basket.y, basket.z, DARK, 6).scale(1, 1, 1)];
    }) : []),
  );
  return { jacket, trousers, gear, rest };
}

/** The same figure close up and from far away. */
interface Model {
  near: Figure;
  far: Figure;
}
const model = (build: () => Figure): Model => ({ near: build(), far: coarse(build) });

export const FIGURES = { ski: model(() => figure(SKIING)), stand: model(() => figure(STANDING)), sit: model(() => figure(SITTING)), tuck: model(() => figure(TUCKED)) };

/** Turned sideways, so that the nose of the board points to +z. */
function sideways(pose: Pose): Figure {
  const all = figure(pose, 'board');
  for (const g of Object.values(all) as Geometry[]) g.rotateY(-Math.PI / 2);
  return all;
}
/** Someone facing +z with the board somewhere else than under both feet. */
function holding(pose: Pose, place: (board: Geometry) => Geometry): Figure {
  const all = figure(pose, 'nothing');
  return { ...all, gear: merged(all.gear, place(snowboard(0))) };
}

export const BOARDERS = {
  ride: model(() => sideways(BOARDING)),
  /** In the queue and on a button lift. */
  wait: model(() => sideways(WAITING)),
  /** Walking, with the board under one arm. */
  carry: model(() => holding({ ...STANDING, tip: null }, board => board.rotateX(Math.PI / 2).rotateY(Math.PI / 2).rotateX(-0.22).translate(0.041, 0.047, 0.004))),
  /** On a chair, with the board hanging from one foot. */
  sit: model(() => holding(SITTING, board => board.rotateY(-Math.PI / 2 + 0.3).translate(-SITTING.stance, SITTING.feet[0] - 0.0105, SITTING.feet[1] + 0.008))),
};

/** Someone on a wooden sledge, facing +z. */
export const SLEDGER = model(() => {
  const { jacket, trousers, rest } = figure({ ...SITTING, feet: [0, 0.047], knee: [0.022, 0.024], hand: [0.014, 0.015, 0.03], elbow: [0.022, 0.026, 0.008] });
  const { gear } = figure(SITTING);
  // Only the helmet: the skis stay at home.
  const { position, normal, color } = gear.attributes;
  const keep = Array.from({ length: position.count }, (_, i) => i).filter(i => position.getY(Math.floor(i / 3) * 3) > 0.03);
  const helmet = new THREE.BufferGeometry();
  for (const [name, from] of [['position', position], ['normal', normal], ['color', color]] as const) {
    helmet.setAttribute(name, new THREE.Float32BufferAttribute(keep.flatMap(i => [from.getX(i), from.getY(i), from.getZ(i)]), 3));
  }
  const wood = 0xc98a4b;
  const sledge = merged(
    ...[-0.017, 0.017].flatMap(x => [bone([x, 0.003, -0.042], [x, 0.003, 0.034], 0.0024, 0.0024, 0x8a93a3, 6), bone([x, 0.003, 0.034], [x, 0.021, 0.052], 0.0024, 0.0024, 0x7a4a26, 6), ...[-0.026, 0.02].map(z => bone([x, 0.003, z], [x * 0.9, 0.017, z], 0.0022, 0.0022, 0x7a4a26, 6))]),
    ...[-0.012, -0.004, 0.004, 0.012].map(x => soft(0.0066, 0.003, 0.076, x, 0.0185, -0.004, wood)), bone([-0.017, 0.02, 0.05], [0.017, 0.02, 0.05], 0.002, 0.002, 0x7a4a26, 6),
  );
  for (const g of [jacket, trousers, rest, helmet]) g.translate(0, 0.021, -0.006);
  return { jacket, trousers, gear: helmet, rest: merged(rest, sledge) };
});

const cloth = (): THREE.MeshStandardMaterial => grained(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), { name: 'cloth', look: 'thing', amount: 0.7 });
const shiny = (): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32 });

const TROUSERS = [0x2b3247, 0x3c4356, 0x5b6478, 0x20242e, 0x8a7a63, 0x3f5a4c, 0x6b3f46, 0xd9dde4].map(c => new THREE.Color(c));
const GEAR = [0xf4f6fa, 0x2f343f, 0xe0402f, 0x2f7de1, 0xf2c200, 0x35a853, 0xe07a1f, 0x9b5fc0].map(c => new THREE.Color(c));

/** Many people in the same pose. Every frame: `begin`, `add` for each, `end`. */
export class Crowd {
  readonly meshes: THREE.InstancedMesh[];
  private count = 0;

  constructor(private readonly model: Model, private readonly most: number) {
    const fabric = cloth();
    const { jacket, trousers, gear, rest } = model.near;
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
    if (this.count >= this.most) return;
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
