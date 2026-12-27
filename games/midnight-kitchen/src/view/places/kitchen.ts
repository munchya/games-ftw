import * as THREE from 'three';
import { hdr } from '../bake';
import { calm, dressed, film, ramp, sheet, wallTiles, wood } from '../textures';
import { glowLamp, group, mainLamp, many, matte, mesh, metal, type Place, spread, sticker, turned } from './common';

function counter(): THREE.Object3D[] {
  const top = mesh(new THREE.BoxGeometry(36, 1, 18.5), dressed(calm(wood(), 0.6, 0.92), [2, 2], 1.5), 10, -0.5, 4.85);
  top.castShadow = false;
  // Years of use: dark damp patches, a dusting of flour, and rings left by mugs.
  const rings = [[0.16, 0.13, 0.024], [0.93, 0.42, 0.026], [0.86, 0.9, 0.024], [0.3, 0.88, 0.022]];
  const used = film(1536, 800, (u, v, broad, fine, grit) => {
    for (const [x, y, r] of rings) {
      const off = Math.abs(Math.hypot(u - x, (v - y) * 0.53) - r);
      if (off < 0.0022 && fine > 0.4) return { color: 0x1d0d05, alpha: 0.6 * (fine - 0.2) };
    }
    const flour = ramp(broad, 0.58, 0.78) * ramp(fine, 0.35, 0.75) * (0.45 + grit * 0.55);
    if (flour > 0.02) return { color: 0xfff3dc, alpha: flour * 0.36 };
    return { color: 0x140a08, alpha: ramp(1 - broad, 0.5, 0.75) * 0.42 };
  });
  return [top, sheet(used, 36, 18.5, 10, 4.85)];
}

function backWall(): THREE.Object3D[] {
  const wall = mesh(new THREE.PlaneGeometry(60, 12), dressed(calm(wallTiles(), 0.65, 0.88), [7.5, 1.5], 1.8), 10, 6, -4.4);
  wall.castShadow = false;
  const ledge = mesh(new THREE.BoxGeometry(60, 0.34, 0.3), matte(0xd8cfbf, 0.5), 10, 0.17, -4.3);
  const night = new THREE.Mesh(new THREE.PlaneGeometry(6, 4.6), new THREE.MeshBasicMaterial({ color: 0x24427a }));
  night.position.set(19, 4.3, -4.3);
  const moon = new THREE.Mesh(new THREE.CircleGeometry(0.62, 32), new THREE.MeshBasicMaterial({ color: hdr(0xfdf3cf, 1.3) }));
  moon.position.set(20.6, 4.1, -4.27);
  const stars = many(new THREE.CircleGeometry(0.035, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), Array.from({ length: 26 }, (_, i) => ({ at: [16.3 + spread(i) * 5.4, 2.3 + spread(i, 1) * 3.8, -4.28], size: 0.6 + spread(i, 2) })));
  const paint = matte(0xe9e2d3, 0.55);
  const frame = [[6.4, 0.3, 19, 1.95], [0.28, 4.8, 15.95, 4.2], [0.28, 4.8, 22.05, 4.2], [0.14, 4.6, 19, 4.2], [6, 0.14, 19, 4.4]].map(([w, h, x, y]) => {
    const bar = mesh(new THREE.BoxGeometry(w, h, 0.3), paint, x, y, -4.2);
    bar.castShadow = false;
    return bar;
  });
  const sill = mesh(new THREE.BoxGeometry(6.9, 0.16, 0.8), paint, 19, 1.76, -4);
  sill.castShadow = false;
  return [wall, ledge, night, moon, stars, ...frame, sill, herb(17.3, 0x6fa53c), herb(20.9, 0x4f8c46)];
}

/** A pot of herbs on the sill. */
function herb(x: number, tone: number): THREE.Group {
  const leaves = many(new THREE.SphereGeometry(0.17, 8, 6).scale(1, 0.5, 0.7), matte(0xffffff, 0.9), Array.from({ length: 26 }, (_, i) => ({
    at: [(spread(i) - 0.5) * 0.8, 0.55 + spread(i, 1) * 0.65, (spread(i, 2) - 0.5) * 0.5], turn: i, size: 0.7 + spread(i, 3) * 0.6, color: i % 3 ? tone : 0x9cc65a,
  })));
  const pot = group(x, -3.95, 0, mesh(new THREE.CylinderGeometry(0.34, 0.24, 0.5, 18), matte(0xb8603a, 0.9), 0, 0.25, 0), leaves);
  pot.position.y = 1.84;
  return pot;
}

/** Pans and tools hanging from a rail. */
function rail(): THREE.Group {
  const steel = metal(0xb9c0c8);
  const copper = metal(0xd0824e, 0.32);
  const iron = matte(0x23252b, 0.55);
  const bar = mesh(new THREE.CylinderGeometry(0.06, 0.06, 9.4, 10).rotateZ(Math.PI / 2), steel, 0, 4.1, 0);
  const all = group(0.2, -4.05, 0, bar);
  const pan = (x: number, r: number, look: THREE.Material) => {
    all.add(
      mesh(new THREE.BoxGeometry(0.13, 1, 0.07), look, x, 3.6, 0.05),
      mesh(new THREE.CylinderGeometry(r, r * 0.86, 0.26, 32).rotateX(Math.PI / 2), look, x, 3.15 - r, 0.1),
      mesh(new THREE.CylinderGeometry(r * 0.8, r * 0.8, 0.02, 32).rotateX(Math.PI / 2), matte(0x2d2a2c, 0.5), x, 3.15 - r, 0.24),
    );
  };
  pan(-3.4, 0.85, iron);
  pan(-1.5, 0.66, copper);
  pan(0, 0.5, copper);
  const ladle = mesh(new THREE.SphereGeometry(0.28, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI), steel, 1.4, 2.35, 0.12);
  all.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.6, 8), steel, 1.4, 3.2, 0.05), ladle);
  for (const x of [2.15, 2.3, 2.45]) all.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 6), steel, x, 2.6, 0.05));
  all.add(mesh(new THREE.CylinderGeometry(0.045, 0.045, 1, 8), iron, 2.3, 3.5, 0.05));
  return all;
}

function mug(color: number, x: number, z: number, turn: number): THREE.Group {
  const glaze = matte(color, 0.3);
  const wall = turned([[0, 0], [0.75, 0], [0.8, 0.1], [0.8, 1.7], [0.7, 1.7], [0.7, 0.15], [0, 0.15]], glaze, 0, 0);
  return group(x, z, turn, wall, mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.05, 24), matte(0x3a1d0e, 0.15), 0, 1.35, 0), mesh(new THREE.TorusGeometry(0.45, 0.11, 10, 24), glaze, 0.95, 0.9, 0));
}

function plates(x: number, z: number): THREE.Group {
  return group(x, z, 0, ...Array.from({ length: 6 }, (_, i) => mesh(new THREE.CylinderGeometry(1.25, 0.85, 0.12, 36), matte(i % 2 ? 0xdfe8f2 : 0xf4d9c6, 0.3), (i % 3) * 0.05, 0.07 + i * 0.16, 0)));
}

/** Two slices are just coming up. */
function toaster(x: number, z: number): THREE.Group {
  const steel = metal(0xd5dbe1, 0.22);
  const black = matte(0x1d1d22, 0.5);
  const crust = matte(0xb8763a, 0.95);
  const crumb = matte(0xf0cd8f, 0.95);
  const slices = [-0.32, 0.32].flatMap(dz => [mesh(new THREE.BoxGeometry(1.5, 0.9, 0.2), crust, 0, 1.75, dz), mesh(new THREE.BoxGeometry(1.32, 0.76, 0.215), crumb, 0, 1.75, dz)]);
  return group(
    x, z, 0.22,
    mesh(new THREE.BoxGeometry(2.5, 1.35, 1.5), steel, 0, 0.85, 0), mesh(new THREE.BoxGeometry(2.6, 0.2, 1.6), black, 0, 0.12, 0),
    mesh(new THREE.BoxGeometry(1.8, 0.04, 0.32), black, 0, 1.54, -0.32), mesh(new THREE.BoxGeometry(1.8, 0.04, 0.32), black, 0, 1.54, 0.32),
    mesh(new THREE.BoxGeometry(0.16, 0.2, 0.5), black, 1.32, 1.05, 0), mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 18).rotateX(Math.PI / 2), black, 0.75, 0.6, 0.78), ...slices,
  );
}

function utensils(x: number, z: number): THREE.Group {
  const all = group(x, z, 0, mesh(new THREE.CylinderGeometry(0.7, 0.6, 1.6, 24), matte(0x4d8a86, 0.4), 0, 0.8, 0));
  const pale = matte(0xc6905c);
  [-0.35, 0, 0.35].forEach((tilt, i) => {
    const head = mesh(new THREE.SphereGeometry(0.28, 16, 12), pale, 0, 2.5, 0);
    head.scale.set(1, 1.3, 0.4);
    const spoon = group(tilt * 0.5, i === 1 ? -0.2 : 0.1, 0, mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 8), pale, 0, 1.2, 0), head);
    spoon.position.y = 0.5;
    spoon.rotation.z = -tilt * 0.8;
    all.add(spoon);
  });
  return all;
}

function spices(x: number, z: number): THREE.Group {
  const glass = [0xc8401f, 0xd99a1e, 0x5f7f32, 0x7a4526];
  const names = ['CHILI', 'CURRY', 'BASIL', 'CLOVE'];
  return group(x, z, 0, ...glass.flatMap((tone, i) => [
    mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.95, 20), matte(tone, 0.4), i * 0.8, 0.48, (i % 2) * 0.12),
    mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.24, 20), matte(0x2b2b30, 0.4), i * 0.8, 1.07, (i % 2) * 0.12),
    sticker(names[i], '#fff4dd', '#4a2a16', 0.5, 0.34, i * 0.8, 0.5, (i % 2) * 0.12 + 0.34),
  ]));
}

function knives(x: number, z: number): THREE.Group {
  const block = mesh(new THREE.BoxGeometry(1, 1.7, 1.2), dressed(wood(256, 128, 2), [1, 1]), 0, 0.85, 0);
  block.rotation.x = -0.22;
  const handles = [-0.3, 0, 0.3].flatMap(dx => [0, 0.42].map(dz => {
    const handle = mesh(new THREE.BoxGeometry(0.15, 0.62, 0.2), matte(0x1f1c1e, 0.45), dx, 1.9 - dz * 0.2, dz - 0.6);
    handle.rotation.x = -0.22;
    return handle;
  }));
  return group(x, z, -0.25, block, ...handles);
}

/** A steel sink with a tall tap, at the end of the counter. */
function sink(x: number, z: number): THREE.Group {
  const steel = metal();
  const arc = mesh(new THREE.TorusGeometry(0.62, 0.1, 12, 28, Math.PI), steel, 0, 2.1, -0.55);
  arc.rotation.y = Math.PI / 2;
  return group(
    x, z, 0,
    mesh(new THREE.BoxGeometry(4.4, 0.16, 2.9), steel, 0, 0.06, 0), mesh(new THREE.BoxGeometry(3.8, 0.02, 2.1), matte(0x2b3138, 0.35), 0, 0.15, 0.2),
    mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 20), steel, 0, 0.17, 0.2),
    mesh(new THREE.CylinderGeometry(0.1, 0.16, 2.1, 14), steel, 0, 1.05, -1.17), arc, mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.4, 14), steel, 0, 1.95, 0.07),
    mesh(new THREE.BoxGeometry(0.5, 0.1, 0.12), steel, 0.4, 0.75, -1.17),
  );
}

/** A loaf on a board, already cut. */
function bread(x: number, z: number): THREE.Group {
  const crust = matte(0xa9652c, 0.95);
  const loaf = mesh(new THREE.CapsuleGeometry(0.62, 1.5, 8, 20).rotateZ(Math.PI / 2), crust, -0.3, 0.6, 0);
  loaf.scale.y = 0.85;
  const cut = [0, 1].flatMap(i => {
    const slice = mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.16, 26), crust, 1.35 + i * 0.4, 0.2 + i * 0.03, 0.25 - i * 0.3);
    const inside = mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.17, 26), matte(0xf0d6a4, 1), slice.position.x, slice.position.y, slice.position.z);
    return [slice, inside];
  });
  return group(x, z, 0.1, mesh(new THREE.BoxGeometry(4, 0.14, 1.9), dressed(wood(512, 256, 3, [0xd9a868, 0xcf9a58, 0xe2b67c]), [1, 1]), 0.2, 0.07, 0), loaf, ...cut);
}

function towel(x: number, z: number): THREE.Group {
  const cloth = matte(0xf0e8da, 1);
  const stripe = matte(0x3f7a8c, 1);
  return group(x, z, 0.3, mesh(new THREE.BoxGeometry(3, 0.09, 2.2), cloth, 0, 0.045, 0), mesh(new THREE.BoxGeometry(2.9, 0.08, 1.2), cloth, 0.05, 0.13, 0.35), ...[-0.9, -0.65, 0.65, 0.9].map(dx => mesh(new THREE.BoxGeometry(0.12, 0.185, 2.22), stripe, dx, 0.095, 0)));
}

export const kitchen: Place = {
  background: 0x10131f,
  ambient: 0.16,
  trail: { color: 0xb8560a, glow: 0x3a1600, shine: 0xffb060 },
  pads: { fill: 0xffffff, strength: 0.1, edge: 0x120a10 },
  build: () => [
    ...counter(), ...backWall(), rail(),
    toaster(-1.9, -2.3), mug(0xc94f4f, 1.6, -2.2, 0.6), plates(4.6, -2.4), spices(6.7, -2.6), bread(11.6, -2.4), utensils(15.2, -2.7), knives(17.2, -2.7), sink(21, -2.4),
    mug(0x4f7fc9, 22.6, 4.4, -0.8), towel(22.4, 13),
    new THREE.HemisphereLight(0xbfcaff, 0x5a3b26, 0.85), ...mainLamp(0xa9c0ff, 1.5, 17, 17, -5),
    // The light over the counter, and the warm strip along the wall.
    glowLamp(0xffcf96, 150, 34, 8, 9, 5), glowLamp(0xffb566, 45, 16, 3, 4.6, -2),
  ],
};
