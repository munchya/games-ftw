import * as THREE from 'three';
import { hdr } from '../bake';
import { calm, chilled, dressed, film, ramp, sheet } from '../textures';
import { glowLamp, group, mainLamp, many, matte, mesh, metal, type Place, spread, sticker, turned } from './common';

/** Inner sides of the cabinet; close, so the walls are always in view. */
const LEFT = -3.4;
const RIGHT = 24.6;
const BACK = -4.4;
const MIDDLE = (LEFT + RIGHT) / 2;
const WIDTH = RIGHT - LEFT;

/** The glass shelf the game is played on, in its steel frame, with the drawers below its front edge. */
function shelf(): THREE.Object3D[] {
  const glass = mesh(new THREE.BoxGeometry(WIDTH, 0.3, 17.4), dressed(calm(chilled(1024, 0x8fb2c6), 0.55, 0.9), [3.4, 2.1], 1.2), MIDDLE, -0.15, 4.3);
  glass.castShadow = false;
  // Frost creeping in from the walls, wires showing through, and shadows of what is below.
  const cold = film(1536, 960, (u, v, broad, fine, grit) => {
    const edge = Math.min(u * 1.6, (1 - u) * 1.6, v);
    const frost = ramp(0.17 - edge + (broad - 0.5) * 0.34 + (fine - 0.5) * 0.16, 0, 0.16);
    if (frost > 0.03) return { color: 0xf2faff, alpha: frost * (0.5 + grit * 0.42) };
    const wire = Math.abs(((v * 11) % 1) - 0.5);
    if (wire < 0.035) return { color: 0xeaf4fa, alpha: 0.3 };
    if (wire < 0.09) return { color: 0x16303f, alpha: 0.22 };
    return { color: 0x16384c, alpha: ramp(1 - broad, 0.42, 0.72) * 0.3 };
  });
  const steel = metal(0xdfe6ec, 0.3);
  const front = [mesh(new THREE.BoxGeometry(WIDTH, 0.5, 0.3), steel, MIDDLE, -0.08, 13.1), mesh(new THREE.BoxGeometry(WIDTH, 0.12, 0.42), matte(0xf4f8fb, 0.4), MIDDLE, 0.2, 13.1)];
  const drawers = [0, 1].flatMap(i => {
    const x = LEFT + WIDTH * (0.25 + i * 0.5);
    return [mesh(new THREE.BoxGeometry(WIDTH / 2 - 0.3, 0.2, 4), matte(0xcfe2ec, 0.4), x, -2.2, 15.4), mesh(new THREE.BoxGeometry(4, 0.3, 0.4), steel, x, -1.9, 17)];
  });
  return [glass, sheet(cold, WIDTH, 17.4, MIDDLE, 4.3), ...front, ...drawers];
}

/** White plastic walls with ledges for more shelves. They face inwards only, so they never hide the game from outside. */
function walls(): THREE.Object3D[] {
  const skin = chilled(768, 0xeaf6ff, 0.12, 0.25);
  const wall = (width: number, x: number, z: number, turn: number) => {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, 12), dressed(skin, [width / 9, 1.3], 0.4, { emissive: 0x9fcbe6, emissiveIntensity: 0.16 }));
    plane.position.set(x, 6, z);
    plane.rotation.y = turn;
    plane.receiveShadow = true;
    return plane;
  };
  const plastic = matte(0xe3ecf1, 0.45);
  const ledges = [1.5, 3.1, 4.7].flatMap(y => [
    mesh(new THREE.BoxGeometry(0.3, 0.2, 16), plastic, LEFT + 0.1, y, 4), mesh(new THREE.BoxGeometry(0.3, 0.2, 16), plastic, RIGHT - 0.1, y, 4),
  ]);
  // Slots the cold air comes out of.
  const vent = [mesh(new THREE.BoxGeometry(4.4, 1.7, 0.16), plastic, 2.2, 3.7, BACK + 0.08), many(new THREE.BoxGeometry(3.8, 0.12, 0.04), matte(0x33444f, 0.7), Array.from({ length: 5 }, (_, i) => ({ at: [2.2, 3.1 + i * 0.3, BACK + 0.18] as [number, number, number] })))];
  const dial = [
    mesh(new THREE.BoxGeometry(4.6, 1.7, 0.2), plastic, 19.4, 3.7, BACK + 0.1), mesh(new THREE.CylinderGeometry(0.52, 0.58, 0.3, 28).rotateX(Math.PI / 2), matte(0xf8fbfd, 0.3), 18.2, 3.7, BACK + 0.34),
    mesh(new THREE.BoxGeometry(0.1, 0.45, 0.06), matte(0x2b7fd0, 0.4), 18.2, 3.9, BACK + 0.52), sticker('4\u00b0C', '#0b2230', '#7fe3ff', 1.8, 0.9, 20.3, 3.75, BACK + 0.22),
  ];
  for (const m of [...ledges, ...vent, ...dial]) m.castShadow = false;
  const strips = [LEFT + 0.12, RIGHT - 0.12].map(x => {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, 12), new THREE.MeshBasicMaterial({ color: hdr(0xeaf7ff, 1.5) }));
    strip.position.set(x, 3.9, 3);
    return strip;
  });
  return [wall(WIDTH, MIDDLE, BACK, 0), wall(18, LEFT, 4.5, Math.PI / 2), wall(18, RIGHT, 4.5, -Math.PI / 2), ...ledges, ...vent, ...dial, ...strips];
}

/** Frost built up in the corners. */
function ice(): THREE.Object3D[] {
  const snow = many(new THREE.IcosahedronGeometry(0.5, 2).scale(1, 0.5, 0.8), matte(0xe9f6ff, 1, 1.4), Array.from({ length: 90 }, (_, i) => {
    const along = spread(i, 4);
    const at: [number, number, number] = i % 3 === 0 ? [LEFT + 0.2 + along * 2.4, 0, BACK + 0.15] : i % 3 === 1 ? [RIGHT - 0.2 - along * 2.4, 0, BACK + 0.15] : [i % 2 ? LEFT + 0.1 : RIGHT - 0.1, 0, BACK + along * 6];
    return { at, size: 0.3 + spread(i, 7) * 0.75, turn: i };
  }));
  const look = new THREE.MeshPhysicalMaterial({ color: 0xcdeaff, roughness: 0.18, emissive: 0x2f7fb0, emissiveIntensity: 0.25 });
  const icicle = new THREE.ConeGeometry(0.09, 0.9, 7).rotateX(Math.PI).translate(0, -0.45, 0);
  const hanging = many(icicle, look, Array.from({ length: 34 }, (_, i) => ({ at: [i % 2 ? LEFT + 0.2 : RIGHT - 0.2, 3.02, BACK + 0.4 + spread(i, 8) * 9], size: 0.35 + spread(i, 9) * 0.8 })));
  return [snow, hanging];
}

function milk(x: number, z: number): THREE.Group {
  const group = new THREE.Group();
  const white = matte(0xf6f8fb, 0.5);
  const blue = matte(0x3f7fd0, 0.5);
  group.add(mesh(new THREE.BoxGeometry(1.5, 2.3, 1.5), white, 0, 1.15, 0), mesh(new THREE.BoxGeometry(1.53, 0.8, 1.53), blue, 0, 0.8, 0));
  const roof = mesh(new THREE.CylinderGeometry(0.02, 1.06, 0.8, 4, 1).rotateY(Math.PI / 4), white, 0, 2.7, 0);
  roof.scale.z = 1;
  group.add(roof, mesh(new THREE.BoxGeometry(1.5, 0.4, 0.08), blue, 0, 3.1, 0), sticker('MILK', '#ffffff', '#1f5fae', 1.3, 0.7, 0, 1.6, 0.76));
  group.position.set(x, 0, z);
  group.rotation.y = 0.3;
  return group;
}

function jar(x: number, z: number, filling: number, lid: number, size = 1): THREE.Group {
  const group = new THREE.Group();
  group.add(turned([[0, 0.04], [0.7, 0.04], [0.76, 0.3], [0.76, 1.2], [0.6, 1.45], [0, 1.45]], new THREE.MeshPhysicalMaterial({ color: filling, roughness: 0.12, clearcoat: 1 }), 0, 0));
  group.add(mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.3, 28), matte(lid, 0.35), 0, 1.6, 0));
  group.add(mesh(new THREE.CylinderGeometry(0.775, 0.775, 0.55, 28, 1, true), matte(0xfff6e2, 0.8), 0, 0.75, 0));
  group.position.set(x, 0, z);
  group.scale.setScalar(size);
  return group;
}

function cheese(x: number, z: number): THREE.Group {
  const group = new THREE.Group();
  const shape = new THREE.Shape([new THREE.Vector2(-1.2, -0.7), new THREE.Vector2(1.2, 0), new THREE.Vector2(-1.2, 0.7)]);
  const yellow = matte(0xffc53d, 0.6);
  group.add(mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.95, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 }).rotateX(-Math.PI / 2), yellow, 0, 0.04, 0));
  const hole = matte(0xd99a1c, 0.8);
  for (const [hx, hy, r] of [[-0.6, 0.6, 0.17], [-0.1, 0.35, 0.12], [0.3, 0.7, 0.1], [-0.9, 0.25, 0.1]]) {
    const dent = mesh(new THREE.SphereGeometry(r, 14, 10), hole, hx, hy, 0.68 - (hx + 1.2) * 0.29);
    dent.scale.z = 0.3;
    group.add(dent);
  }
  group.position.set(x, 0, z);
  group.rotation.y = 0.35;
  return group;
}

function lettuce(x: number, z: number): THREE.Group {
  const group = new THREE.Group();
  for (let i = 0; i < 12; i++) {
    const leaf = mesh(new THREE.SphereGeometry(0.62, 14, 10), matte(i % 2 ? 0x7dbb45 : 0x9ad35c, 0.8), Math.cos(i * 2.4) * 0.42, 0.55 + (i % 3) * 0.12, Math.sin(i * 2.4) * 0.42);
    leaf.scale.set(1, 0.85, 0.4);
    leaf.rotation.set(0.3, i * 2.4, 0.25);
    group.add(leaf);
  }
  group.position.set(x, 0, z);
  return group;
}

function bottle(x: number, z: number, color: number): THREE.Mesh {
  return turned([[0, 0], [0.5, 0], [0.55, 0.15], [0.55, 1.9], [0.22, 2.6], [0.22, 3.1], [0.27, 3.1], [0.27, 3.4], [0, 3.4]], new THREE.MeshPhysicalMaterial({ color, roughness: 0.1, clearcoat: 1 }), x, z);
}

/** A tray with a dozen eggs. */
function eggs(x: number, z: number): THREE.Group {
  const shells = many(new THREE.SphereGeometry(0.3, 18, 14).scale(1, 1.25, 1), matte(0xffffff, 0.6, 0.7), Array.from({ length: 12 }, (_, i) => ({
    at: [(i % 6) * 0.68 - 1.7, 0.55, Math.floor(i / 6) * 0.7 - 0.35], color: [0xf3d3b0, 0xfbeedd, 0xe3b48a][i % 3],
  })));
  shells.castShadow = true;
  return group(x, z, 0.06, mesh(new THREE.BoxGeometry(4.3, 0.42, 1.6), matte(0x8d99a0, 1, 1.6), 0, 0.21, 0), shells);
}

function can(x: number, z: number, tone: number, name: string, paper: string): THREE.Group {
  return group(x, z, 0, mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.45, 26), matte(tone, 0.3, 0.6), 0, 0.78, 0), mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.1, 26), metal(), 0, 1.55, 0), sticker(name, paper, '#ffffff', 0.62, 0.5, 0, 0.85, 0.43));
}

/** Squeezy bottle standing on its cap. */
function squeezy(x: number, z: number, tone: number, name: string, paper: string): THREE.Group {
  return group(x, z, 0, turned([[0, 0], [0.36, 0], [0.4, 0.4], [0.55, 0.6], [0.58, 2], [0.42, 2.35], [0, 2.4]], matte(tone, 0.35, 0.6), 0, 0), sticker(name, paper, '#ffffff', 0.85, 0.55, 0, 1.3, 0.6));
}

function yoghurt(x: number, z: number): THREE.Group {
  return group(x, z, 0, mesh(new THREE.CylinderGeometry(0.52, 0.4, 0.95, 24), matte(0xfafcff, 0.4), 0, 0.48, 0), mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.05, 24), metal(0xe8c9d6, 0.35), 0, 0.98, 0), sticker('YOG', '#e0568a', '#ffffff', 0.55, 0.38, 0, 0.52, 0.5));
}

export const fridge: Place = {
  background: 0x0c1a24,
  ambient: 0.16,
  trail: { color: 0xa3142c, glow: 0x35020a, shine: 0xff9aa8, seeds: 0xe8b04a },
  pads: { fill: 0x0e4468, strength: 0.34, edge: 0x062033 },
  build: () => [
    ...shelf(), ...walls(), ...ice(),
    // The shelf is packed along the back.
    can(-1.9, -2.9, 0x2468c8, 'COLA', '#1a4c98'), can(-0.9, -3.1, 0xd0342c, 'COLA', '#9c1f1c'), yoghurt(0.3, -3),
    milk(6, -3), jar(8, -2.9, 0xb3202f, 0xf0e2c0), eggs(11.2, -3), cheese(15, -2.7), lettuce(17.6, -2.9), squeezy(19.4, -3, 0xc9241c, 'KETCHUP', '#a01612'), squeezy(20.7, -2.9, 0xe8b21c, 'MUSTARD', '#a87208'), bottle(22, -3, 0x2f8f5a), jar(23.3, -2.8, 0x6a2f86, 0xd84f4f, 0.85),
    jar(23.1, 3.6, 0xd6a21c, 0x4f86c9, 0.95), yoghurt(23.4, 5.2), lettuce(22.6, 11.6),
    new THREE.HemisphereLight(0xd6ecff, 0x3f5a6c, 0.8), ...mainLamp(0xe4f3ff, 1.35, 11, 19, -3), glowLamp(0xcdebff, 45, 20, 1, 4.6, 2), glowLamp(0xfff1d0, 40, 20, 20, 4.6, 2), glowLamp(0xe4f5ff, 30, 18, 10.6, 5, 9),
  ],
};
