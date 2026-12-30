import * as THREE from 'three';
import { between, type Joints, onBack, type Stance, within } from './pose';

type Vec = THREE.Vector3;
const vec = (x = 0, y = 0, z = 0): Vec => new THREE.Vector3(x, y, z);
const ACROSS = vec(1, 0, 0);
const UP = vec(0, 1, 0);
const AHEAD = vec(0, 0, 1);
const turned = (axis: Vec, angle: number) => new THREE.Quaternion().setFromAxisAngle(axis, angle);
const mix = (a: number, b: number, f: number) => a + (b - a) * f;
const soft = (t: number) => t * t * (3 - 2 * t);

/** Meters from the fist to the tip of a pole. */
export const POLES = 1.42;
/** Boots are low, so the shin is as long as a real one. */
const [THIGH, SHIN, ARM, FOREARM] = [0.45, 0.43, 0.3, 0.29];
const ANKLE = 0.125;
/** Where the binding holds the toe of the boot, over the snow and ahead of the middle of the foot. */
const TOE = vec(0, 0.035, 0.13);
/** The hips stay this high, whatever the legs do. */
const HIPS = 0.95;

/** An arm: how far the upper part is swung forward, and how much more the lower one, in radians. */
type Arm = readonly [swing: number, bent: number];
/** Between three arms: `a` at -1, `b` at 0 and `c` at 1. */
const swing = (at: number, [a, b, c]: readonly [Arm, Arm, Arm]): Arm => {
  const [from, to, f] = at < 0 ? [b, a, -at] : [b, c, at];
  return [mix(from[0], to[0], f), mix(from[1], to[1], f)];
};
const STRIDING = [[-1.05, 0.08], [0.05, 0.6], [0.72, 0.8]] as const;
const POLING = [[-1.15, 0.05], [0, 0.7], [0.6, 1.4]] as const;

/** Where all joints of a cross-country skier are. Legs and arms swing past hips that stay level; they face +z and stand on 0. */
export function nordicPose({ low, lean, wedge = 0, stride, poling = 0, push, bank = 0, cheer = 0, flail = 0, fall = 0, legs, lost, time = 0 }: Stance): Joints {
  /** How far the legs are apart, 0 to 1, and which of ours pushes: -1 is the right one, on the side of -x. */
  const apart = stride ? Math.sin((Math.min(2, Math.max(0, stride.phase)) / 2) * Math.PI) * stride.much * (1 - poling) : 0;
  const pushes = stride ? -stride.side : 1;
  // From the front (0) to the back (1) with both arms, and to the front again.
  const phase = push?.phase ?? 2;
  const back = phase < 1 ? soft(phase) : 1 - soft(Math.min(1, phase - 1));
  const crunch = back * poling;

  const edge = turned(AHEAD, lean);
  const hip = vec(-Math.sin(lean) * HIPS * 0.8 - pushes * apart * 0.05, HIPS * mix(1, Math.cos(lean), 0.9) - low * 0.2 - crunch * 0.03, -0.05 - low * 0.12 - crunch * 0.09);
  hip.y += bank * hip.x;
  const tip = (0.36 + low * 0.72 + crunch * 0.6) * (1 - cheer * 0.95);
  const curl = Math.min(1, 0.25 + low * 0.5 + crunch * 0.4) * (1 - cheer);
  const body = turned(AHEAD, lean * 0.4).multiply(turned(UP, -pushes * apart * 0.17)).multiply(turned(ACROSS, tip));
  const on = (x: number, y: number, z: number) => onBack({ hip, body, curl }, x, y, z);
  const j: Joints = { hip, body, curl, sockets: [], knees: [], ankles: [], shoulders: [], elbows: [], hands: [], grips: [], feet: [], planks: [], skis: [-1, 1].map((_, i) => !cheer && !lost?.[i]), board: null, head: hip, look: body };

  [-1, 1].forEach(s => {
    /** Each arm and leg flies its own way. */
    const wild = (n: number) => Math.sin(fall * (23 + n * 5) + s * (1.3 + n) + n * 2.1) * flail;
    const behind = s === pushes;
    // The one behind rolls up over its toe; the ski stays on the snow.
    const base = vec(s * (0.13 + wedge * 0.12), 0, (behind ? -0.6 : 0.27) * apart);
    base.y = bank * base.x;
    // In a plow the tips are close to each other.
    const flat = turned(UP, -s * wedge * 0.3).multiply(edge);
    if (legs) {
      base.lerp(legs.at.clone().add(vec(s * 0.15, 0, 0)), legs.set);
      flat.slerp(legs.turn, legs.set);
    }
    if (flail > 0) {
      base.add(vec(s * (0.08 * flail + wild(1) * 0.08), Math.abs(wild(2)) * 0.13, wild(3) * 0.2));
      flat.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(wild(4) * 0.35, wild(5) * 0.5, wild(6) * 0.3)));
    }
    const turn = flat.clone().multiply(turned(ACROSS, behind ? 0.95 * apart ** 1.5 : crunch * 0.08));
    const foot = base.clone().add(TOE.clone().applyQuaternion(flat)).sub(TOE.clone().applyQuaternion(turn));
    const ankle = vec(0, ANKLE, -0.01).applyQuaternion(turn).add(foot);
    const socket = on(s * 0.09, -0.075, 0);
    // Nobody's leg gets longer: a foot that is too far away comes along.
    const short = within(ankle, socket, THIGH + SHIN);
    for (const p of [ankle, foot, base]) p.add(short);
    j.feet.push({ at: foot, turn });
    j.planks!.push({ at: base, turn: flat });
    j.sockets.push(socket);
    j.ankles.push(ankle);
    j.knees.push(between(socket, ankle, THIGH, SHIN, vec(s * 0.06 - lean * 0.5, 0, 1)));

    const shoulder = on(s * 0.19, 0.42, 0);
    // The arm on the side of the leg behind goes forward, the other one back.
    const legged = swing((behind ? 1 : -1) * apart, STRIDING);
    const both = swing(1 - back * 2, POLING);
    const [arm, bent] = [mix(legged[0], both[0], poling), mix(legged[1], both[1], poling)];
    const part = (angle: number, long: number) => vec(s * 0.12 * long, -Math.cos(angle) * long, Math.sin(angle) * long);
    const hand = shoulder.clone().add(part(arm, ARM)).add(part(arm + bent, FOREARM));
    // In a tuck the hands are in front of the chin, and the poles under the arms.
    if (low > 0) hand.lerp(shoulder.clone().add(vec(-s * 0.09, -0.2, 0.36)), low);
    if (flail > 0) hand.lerp(on(s * (0.5 + wild(7) * 0.18), 0.42 + wild(8) * 0.4, 0.2 + wild(9) * 0.4), flail);
    if (cheer > 0) hand.lerp(on(s * 0.3, 0.98 + Math.sin(time * 5.5 + s * 0.6) * 0.05, 0.06), cheer);
    hand.add(within(hand, shoulder, ARM + FOREARM));
    j.shoulders.push(shoulder);
    j.hands.push(hand);
    j.elbows.push(between(shoulder, hand, ARM, FOREARM, vec(s * 0.55, -0.4, -0.9)));
    if (cheer) {
      j.grips.push(null);
      return;
    }
    // The tip stands in the snow behind the hand, wherever that is. On the way back to the front it only just lifts.
    const aside = s * 0.05;
    const lift = phase > 1 ? Math.sin((Math.min(2, phase) - 1) * Math.PI) * 0.05 * poling : 0;
    const down = Math.max(-POLES * 0.995, bank * (hand.x + aside) + lift - hand.y);
    const way = vec(aside, down, -Math.sqrt(Math.max(0, POLES * POLES - aside * aside - down * down)));
    if (low > 0) way.lerp(vec(s * 0.12, Math.max(down, -0.25), -1.38), low).setLength(POLES);
    if (flail > 0) way.normalize().lerp(vec(s * 0.8 + wild(10) * 0.5, -0.45 + wild(11) * 0.6, wild(12) * 0.8).normalize(), flail * 0.8);
    j.grips.push(way.normalize().negate());
  });
  j.head = on(0, 0.665 - low * 0.03, 0.035 - low * 0.09);
  // The eyes stay on the trail.
  j.look = turned(AHEAD, lean * 0.2).multiply(turned(UP, -lean * 0.4)).multiply(turned(ACROSS, 0.1 + low * 0.16 + crunch * 0.22));
  return j;
}
