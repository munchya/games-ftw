import * as THREE from 'three';
import type { Pose } from '../sim/nightlife';
import { between, type Joints, onBack, reach, within } from './pose';

const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ACROSS = vec(1, 0, 0);
const UP = vec(0, 1, 0);
const AHEAD = vec(0, 0, 1);
const turned = (axis: THREE.Vector3, angle: number) => new THREE.Quaternion().setFromAxisAngle(axis, angle);
const mix = (a: number, b: number, f: number) => a + (b - a) * f;
const soft = (t: number) => t * t * (3 - 2 * t);
const part = (n: number) => n - Math.floor(n);

/** Meters from one step of a foot to its next. */
export const STRIDE = { walking: 1.36, running: 2.3, skating: 6 };
/** Meters from the ground to the top of what they sit on. */
export const STOOL = 0.4;
const [THIGH, SHIN, ARM, FOREARM] = [0.45, 0.43, 0.3, 0.29];
/** The ankle over the sole, and where the ball and the heel of the foot are. */
const ANKLE = 0.1;
const BALL = 0.12;
const HEEL = -0.09;

interface Step {
  /** Meters ahead of the hips, and over the ground. */
  ahead: number;
  up: number;
  /** How far the toes point down. */
  tip: number;
}
/** Where a foot is in its step. The first `down` of it stands on the ground, which moves back below the body. */
function stepOf(t: number, down: number, stride: number, lift: number, kick: number): Step {
  const reach = down * stride;
  const front = reach * 0.46;
  if (t < down) {
    const on = t / down;
    // It lands on the heel, and leaves with the toes.
    return { ahead: front - t * stride, up: 0, tip: on < 0.16 ? -0.32 * (1 - on / 0.16) * (kick > 0 ? 0.3 : 1) : Math.max(0, (on - 0.62) / 0.38) ** 1.6 * 0.85 };
  }
  const on = (t - down) / (1 - down);
  const high = Math.sin(Math.PI * Math.min(1, on ** 0.8));
  return { ahead: mix(front - reach, front, soft(on)) - high * kick * 0.3 * (1 - on), up: high * lift + Math.sin(Math.PI * Math.min(1, on * 1.4)) * kick, tip: on < 0.7 ? mix(0.85, -0.1, soft(on / 0.7)) : mix(-0.1, -0.32 * (kick > 0 ? 0.3 : 1), (on - 0.7) / 0.3) };
}
/** A foot that tips over its ball or its heel, so that the part on the ground stays there. */
function footAt(x: number, { ahead, up, tip }: Step, out: number): { at: THREE.Vector3; turn: THREE.Quaternion } {
  const turn = turned(UP, out).multiply(turned(ACROSS, tip));
  const around = tip > 0 ? BALL : HEEL;
  const flat = vec(0, 0, around).applyQuaternion(turned(UP, out));
  return { at: vec(x, up, ahead).add(flat).sub(vec(0, 0, around).applyQuaternion(turn)), turn };
}

/** What everybody in winter clothes has in common: the rest follows from the hips, the back, the feet and the hands. */
function put({ hip, body, curl, feet, hands, look, knees = AHEAD }: { hip: THREE.Vector3; body: THREE.Quaternion; curl: number; feet: Joints['feet']; hands: THREE.Vector3[]; look: THREE.Quaternion; knees?: THREE.Vector3 }): Joints {
  const back = { hip, body, curl };
  const j: Joints = { ...back, sockets: [], knees: [], ankles: [], shoulders: [], elbows: [], hands: [], grips: [null, null], feet, skis: [false, false], board: null, head: onBack(back, 0, 0.665, 0.035), look };
  [-1, 1].forEach((s, i) => {
    const socket = onBack(back, s * 0.095, -0.075, 0);
    const ankle = vec(0, ANKLE, -0.01).applyQuaternion(feet[i].turn).add(feet[i].at);
    const short = within(ankle, socket, THIGH + SHIN);
    ankle.add(short);
    feet[i].at.add(short);
    j.sockets.push(socket);
    j.ankles.push(ankle);
    j.knees.push(between(socket, ankle, THIGH, SHIN, vec(s * 0.08, 0, 0).add(knees)));
    const shoulder = onBack(back, s * 0.2, 0.42, 0);
    const hand = hands[i].clone();
    hand.add(within(hand, shoulder, ARM + FOREARM));
    j.shoulders.push(shoulder);
    j.hands.push(hand);
    j.elbows.push(between(shoulder, hand, ARM, FOREARM, vec(s * 0.45, -0.35, -0.9).applyQuaternion(body)));
  });
  return j;
}
/** A hand on an arm that swings from the shoulder. `swing` is forward, `bent` how far the elbow is. */
const swung = (back: Pick<Joints, 'hip' | 'body' | 'curl'>, s: number, swing: number, bent: number): THREE.Vector3 => {
  const arm = (angle: number, long: number) => vec(s * 0.1 * long, -Math.cos(angle) * long, Math.sin(angle) * long);
  return onBack(back, s * 0.215, 0.42, 0).add(arm(swing, ARM).add(arm(swing + bent, FOREARM)).applyQuaternion(back.body));
};

function moving(doing: 'walking' | 'running', meters: number, luck: number): Joints {
  const runs = doing === 'running';
  const stride = STRIDE[doing];
  const at = part(meters / stride + luck);
  const beat = at * Math.PI * 2;
  const down = runs ? 0.36 : 0.61;
  const feet = [0.5, 0].map((later, i) => footAt((i ? 1 : -1) * (runs ? 0.06 : 0.085), stepOf(part(at + later), down, stride, runs ? 0.1 : 0.05, runs ? 0.2 : 0), (i ? 1 : -1) * 0.1));
  // Highest over the foot in the middle of its step when walking, and between two steps when running.
  const middle = (down / 2) * Math.PI * 4;
  const bounce = Math.cos(beat * 2 - middle);
  // The left foot carries them in the first half.
  const carried = Math.cos(beat - middle / 2);
  const hip = vec(carried * (runs ? 0.012 : 0.022), runs ? 0.97 - bounce * 0.035 : 0.975 + bounce * 0.018, 0);
  const sway = -Math.cos(beat - middle / 4) * (runs ? 0.16 : 0.09);
  const body = turned(UP, sway).multiply(turned(AHEAD, carried * -0.025)).multiply(turned(ACROSS, runs ? 0.2 : 0.05 + luck * 0.04));
  const back = { hip, body, curl: runs ? 0.12 : 0.08 + luck * 0.1 };
  // Arms go against the legs, a bit less when it is cold.
  const swing = Math.cos(beat - 0.25) * (runs ? 0.75 : 0.3 + luck * 0.22);
  const hands = [1, -1].map((side, i) => swung(back, i ? 1 : -1, side * swing + (runs ? -0.15 : 0.02), runs ? 1.45 + side * swing * 0.3 : 0.28 + Math.max(0, side * swing) * 0.7));
  return put({ ...back, feet, hands, look: turned(UP, Math.sin(beat * 0.5) * 0.02).multiply(turned(ACROSS, runs ? 0.05 : 0.07)) });
}

function skating(meters: number, luck: number): Joints {
  const at = part(meters / STRIDE.skating + luck) * Math.PI * 2;
  // Positive while they glide on the left foot.
  const on = Math.sin(at);
  const side = Math.sign(on) * Math.abs(on) ** 0.6;
  const hip = vec(side * 0.1, 0.87 + Math.abs(on) * 0.03, -0.06);
  const feet = [-1, 1].map(s => {
    // The other leg pushes out and back, and comes home close to the ice.
    const push = Math.max(0, -s * side);
    const out = s * push * 0.45;
    return { at: vec(s * 0.09 + s * push * 0.26 + side * 0.07, push * 0.07 * (1 + Math.cos(at * 2)) * 0.5, -push * 0.34), turn: turned(UP, out).multiply(turned(ACROSS, push * 0.25)).multiply(turned(AHEAD, -s * push * 0.2)) };
  });
  const body = turned(AHEAD, -side * 0.1).multiply(turned(UP, -side * 0.12)).multiply(turned(ACROSS, 0.36));
  const back = { hip, body, curl: 0.2 };
  // Some hold their hands behind them like speed skaters, others swing their arms.
  const hands = luck > 0.6 ? [-1, 1].map(s => onBack(back, s * 0.05, 0.02 + s * 0.02, -0.2)) : [-1, 1].map(s => swung(back, s, -s * side * 0.6 + 0.15, 0.6).add(vec(s * 0.12, 0, 0)));
  return put({ ...back, feet, hands, look: turned(UP, side * 0.1).multiply(turned(ACROSS, 0.08)) });
}

/** Someone who stands or sits together with others: they look around, listen, and talk with their hands. */
function together(sits: boolean, beat: number, luck: number, cheer: number): Joints {
  const talks = soft(Math.min(1, Math.max(0, Math.sin(beat * 0.9) * 2.2)));
  const around = Math.sin(beat * 0.6) * 0.4 + Math.sin(beat * 0.23 + luck * 9) * 0.2;
  const nod = talks * Math.sin(beat * 6) * 0.07 + Math.max(0, Math.sin(beat * 0.37)) * 0.05;
  const breath = Math.sin(beat * 1.7) * 0.004 - cheer * (0.03 + 0.03 * Math.sin(beat * 6));
  // Their weight goes from one leg to the other.
  const weight = Math.sin(beat * 0.31 + luck * 20);
  const hip = sits ? vec(0, STOOL + 0.175, -0.05) : vec(weight * 0.035, 1.005 - Math.abs(weight) * 0.012 + breath, 0);
  const lean = sits ? 0.1 + 0.12 * soft(0.5 + 0.5 * Math.sin(beat * 0.29 + luck * 7)) : 0.02;
  const body = turned(UP, around * 0.25).multiply(turned(AHEAD, sits ? 0 : weight * 0.03)).multiply(turned(ACROSS, lean));
  const back = { hip, body, curl: (sits ? 0.2 : 0.06) + luck * 0.08 };
  const feet = [-1, 1].map(s => (sits
    ? { at: vec(s * (0.11 + luck * 0.04), 0, 0.36 + s * (luck - 0.5) * 0.14), turn: turned(UP, s * 0.16) }
    : { at: vec(s * (0.1 + luck * 0.04), 0, s * (luck - 0.5) * 0.08), turn: turned(UP, s * (0.16 + luck * 0.14)) }));
  const calm = Math.floor(luck * 50) % 4;
  const hands = [-1, 1].map(s => {
    // Doing nothing: in the pockets, around something warm to drink, or just hanging down.
    const idle = sits ? (calm < 2 ? vec(s * 0.05, 0.72, 0.28) : vec(s * 0.13, 0.63, 0.24))
      : calm < 2 ? onBack(back, s * 0.185, -0.03, 0.115) : calm === 2 ? onBack(back, s * 0.035, 0.24, 0.26) : swung(back, s, 0.06, 0.22);
    const wave = onBack(back, s * (0.17 + Math.sin(beat * 3.1 + s) * 0.06), 0.24 + Math.sin(beat * 4.3 + s * 1.4) * 0.07, 0.32 + Math.sin(beat * 2.3) * 0.05);
    // Mostly one hand talks.
    idle.lerp(wave, talks * (s === (luck > 0.5 ? 1 : -1) ? 1 : 0.35));
    // Up in the air to the music, one arm or both.
    return cheer && (luck < 0.6 || s === 1) ? idle.lerp(onBack(back, s * 0.26, 0.9 + Math.sin(beat * 6 + s) * 0.05, 0.12), cheer) : idle;
  });
  const look = turned(UP, around).multiply(turned(ACROSS, 0.04 + nod));
  return put({ ...back, feet, hands, look, knees: sits ? vec(0, 1, 0.4) : AHEAD });
}

/** Where all joints of someone in winter clothes are. `beat` is a clock, `meters` how far they have gone, and `luck` (0 to 1) their own manner. `cheer` (0 to 1) throws their arms up. They face +z and stand on 0. */
export function walk(doing: Pose['doing'], beat: number, meters: number, luck: number, cheer = 0): Joints {
  if (doing === 'walking' || doing === 'running') return moving(doing, meters, luck);
  if (doing === 'skating') return skating(meters, luck);
  return together(doing === 'sitting', beat, luck, cheer);
}

/** Somebody who takes pictures, on one knee or standing, and where their camera is. Now and then they look at what they got. */
export function shooting(beat: number, luck: number, kneels: boolean, up: number): { joints: Joints; camera: { at: THREE.Vector3; turn: THREE.Quaternion }; aims: boolean } {
  const checks = soft(Math.min(1, Math.max(0, (Math.sin(beat * 0.42 + luck * 40) - 0.72) * 6)));
  const sway = Math.sin(beat * 0.5 + luck * 30);
  const yaw = sway * 0.05;
  const hip = kneels ? vec(sway * 0.01, 0.56, -0.08) : vec(sway * 0.03, 0.965, -0.04);
  const body = turned(UP, yaw).multiply(turned(ACROSS, kneels ? 0.1 : 0.14));
  const back = { hip, body, curl: 0.16 + checks * 0.12 };
  const feet = kneels
    ? [footAt(-0.12, { ahead: -0.63, up: 0, tip: 1.2 }, 0), footAt(0.14, { ahead: 0.31, up: 0, tip: 0 }, 0.12)]
    : [footAt(-0.15, { ahead: -0.16, up: 0, tip: 0 }, -0.35), footAt(0.13, { ahead: 0.14, up: 0, tip: 0 }, 0.12)];
  const look = turned(UP, yaw).multiply(turned(ACROSS, mix(-up, 0.62, checks)));
  const at = onBack(back, 0, 0.665, 0.035).add(vec(0, 0.022, 0.185).applyQuaternion(look)).lerp(onBack(back, 0, 0.3, 0.34), checks);
  const turn = turned(UP, yaw).multiply(turned(ACROSS, mix(-up, -0.25, checks)));
  const on = (x: number, y: number, z: number) => vec(x, y, z).applyQuaternion(turn).add(at);
  // One hand at the button, the other one carries the lens.
  const hands = [on(-0.095, -0.02, -0.01), on(0.015, -0.07, 0.1)];
  const joints = put({ ...back, feet, hands, look });
  // Elbows down and close to the body, which keeps a camera still.
  hands.forEach((hand, i) => reach(joints, i, hand));
  return { joints, camera: { at, turn }, aims: checks < 0.1 };
}
