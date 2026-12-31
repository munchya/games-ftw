import * as THREE from 'three';
import { BONES } from './bodies';
import { CURL, type Joints, onBack, SPINE } from './pose';

type Vec = THREE.Vector3;
const vec = (x = 0, y = 0, z = 0): Vec => new THREE.Vector3(x, y, z);
/** The body's own bones, then what they have on their feet and in their hands. */
export const ALL_BONES: readonly string[] = [...BONES, 'bootR', 'bootL', 'skiR', 'skiL', 'poleR', 'poleL', 'board'];
/** Where the numbers of each bone start. */
const ROW: Readonly<Record<string, number>> = Object.fromEntries(ALL_BONES.map((name, i) => [name, i * 12]));
/** How many numbers one person needs: three rows of four for each bone. */
export const BONE_NUMBERS = ALL_BONES.length * 12;

const ONE = vec(1, 1, 1);
const UP = vec(0, 1, 0);
const AHEAD = vec(0, 0, 1);
const ACROSS = vec(1, 0, 0);
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0);

/** Axes from a direction and roughly where a second one points. */
function axes(way: Vec, second: Vec): THREE.Matrix4 {
  const y = way.clone().normalize();
  const z = second.clone().addScaledVector(y, -second.dot(y));
  // Both in one line: any direction across will do.
  if (z.lengthSq() < 1e-6) z.set(y.z, y.x, y.y).addScaledVector(y, -(y.x * y.z + y.y * y.x + y.z * y.y));
  z.normalize();
  return new THREE.Matrix4().makeBasis(vec().crossVectors(y, z), y, z);
}
/** Moves what is at `from` on the upright body to `to`, and turns it there. */
const rigid = (from: Vec, to: Vec, turn: THREE.Quaternion): THREE.Matrix4 => new THREE.Matrix4().compose(to, turn, ONE).multiply(new THREE.Matrix4().makeTranslation(-from.x, -from.y, -from.z));
/** A limb from `a` to `b` on the upright body, now between `from` and `to`. The third directions keep it from twisting. */
function limb(a: Vec, b: Vec, out: Vec, from: Vec, to: Vec, now: Vec): THREE.Matrix4 {
  const [was, is] = [b.clone().sub(a), to.clone().sub(from)];
  return new THREE.Matrix4().makeTranslation(from.x, from.y, from.z)
    .multiply(axes(is, now)).multiply(new THREE.Matrix4().makeScale(1, is.length() / was.length(), 1)).multiply(axes(was, out).transpose())
    .multiply(new THREE.Matrix4().makeTranslation(-a.x, -a.y, -a.z));
}
/** Where a knee or an elbow sticks out. Hardly bent, it is where it usually would be. */
function bend(a: Vec, middle: Vec, b: Vec, usual: Vec): Vec {
  const way = b.clone().sub(a).normalize();
  const off = middle.clone().sub(a);
  off.addScaledVector(way, -off.dot(way));
  const sure = THREE.MathUtils.smoothstep(off.length(), 0.01, 0.05);
  return off.setLength(sure).addScaledVector(usual, 1 - sure);
}
/** How far a fist can tip toward the forearm: the cosine of the angle between it and the pole. */
const WRIST = 0.64;

/** Works out all bones of a person and writes them down from `at` on. `rest` is their upright body, and `long` how long their skis are next to usual ones. */
export function writeBones(j: Joints, rest: Readonly<Record<string, Vec>>, into: Float32Array, at: number, long = 1): void {
  const put = (name: string, m: THREE.Matrix4) => {
    const { elements: e } = m;
    const o = at + ROW[name];
    for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) into[o + row * 4 + col] = e[col * 4 + row];
  };
  const back = (y: number) => j.body.clone().multiply(new THREE.Quaternion().setFromAxisAngle(ACROSS, (Math.min(SPINE, y) / SPINE) * CURL * j.curl));
  put('hips', rigid(vec(), j.hip, j.body));
  for (const [name, y] of [['spine', 0.2], ['chest', 0.4]] as const) put(name, rigid(vec(0, y, 0), onBack(j, 0, y, 0), back(y)));
  put('neck', rigid(rest.neck, onBack(j, rest.neck.x, rest.neck.y, rest.neck.z), back(SPINE).slerp(j.look, 0.35)));
  const head = rigid(rest.skull.clone().add(vec(0, -0.025, -0.01)), j.head, j.look);
  if (j.skull) {
    // It grows from the neck up.
    const { x, y, z } = rest.neck;
    head.multiply(new THREE.Matrix4().makeTranslation(x, y, z)).multiply(new THREE.Matrix4().makeScale(j.skull, j.skull, j.skull)).multiply(new THREE.Matrix4().makeTranslation(-x, -y, -z));
  }
  put('head', head);

  ['R', 'L'].forEach((s, i) => {
    const knee = bend(j.sockets[i], j.knees[i], j.ankles[i], AHEAD.clone().applyQuaternion(j.body));
    put(`thigh${s}`, limb(rest[`socket${s}`], rest[`knee${s}`], AHEAD, j.sockets[i], j.knees[i], knee));
    // The joint is where the boot ends; the trousers go on over it.
    const shin = j.ankles[i].clone().sub(j.knees[i]).setLength(rest[`ankle${s}`].distanceTo(rest[`knee${s}`]) * 0.93);
    put(`shin${s}`, limb(rest[`knee${s}`], rest[`ankle${s}`], AHEAD, j.knees[i], shin.add(j.knees[i]), knee));

    const [index, pinky, wrist, palm] = [rest[`index${s}`], rest[`pinky${s}`], rest[`wrist${s}`], rest[`palm${s}`]];
    const fore = j.hands[i].clone().sub(j.elbows[i]).normalize();
    let grip = (j.grips[i] ?? UP).clone();
    const along = grip.dot(fore);
    if (Math.abs(along) > WRIST) {
      const across = grip.clone().addScaledVector(fore, -along);
      if (across.lengthSq() < 1e-4) across.copy(j.grips[i] ? UP : AHEAD).addScaledVector(fore, -(j.grips[i] ? fore.y : fore.z));
      grip = across.setLength(Math.sqrt(1 - WRIST * WRIST)).addScaledVector(fore, Math.sign(along) * WRIST);
    }
    const hand = j.hands[i];
    const fist = new THREE.Matrix4().makeTranslation(hand.x, hand.y, hand.z).multiply(axes(grip, fore)).multiply(axes(index.clone().sub(pinky), palm.clone().sub(wrist)).transpose()).multiply(new THREE.Matrix4().makeTranslation(-palm.x, -palm.y, -palm.z));
    put(`hand${s}`, fist);
    const end = wrist.clone().applyMatrix4(fist);
    const was = bend(rest[`shoulder${s}`], rest[`elbow${s}`], wrist, vec(0, 0, -1));
    const out = bend(j.shoulders[i], j.elbows[i], end, vec(0, -0.8, -0.6));
    put(`arm${s}`, limb(rest[`shoulder${s}`], rest[`elbow${s}`], was, j.shoulders[i], j.elbows[i], out));
    put(`fore${s}`, limb(rest[`elbow${s}`], wrist, was, j.elbows[i], end, out));

    const foot = new THREE.Matrix4().compose(j.feet[i].at, j.feet[i].turn, ONE);
    put(`boot${s}`, foot);
    put(`ski${s}`, j.skis[i] ? (j.planks ? new THREE.Matrix4().compose(j.planks[i].at, j.planks[i].turn, ONE) : foot.clone()).multiply(new THREE.Matrix4().makeScale(1, 1, long)) : NOWHERE);
    const pole = j.grips[i];
    put(`pole${s}`, pole ? new THREE.Matrix4().compose(hand, new THREE.Quaternion().setFromUnitVectors(UP, pole), ONE) : NOWHERE);
  });
  put('board', j.board ? new THREE.Matrix4().compose(j.board.at, j.board.turn, ONE) : NOWHERE);
}
