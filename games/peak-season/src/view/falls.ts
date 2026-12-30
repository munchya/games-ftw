import * as THREE from 'three';
import type { Stance } from './riders';

/** A moment of a fall. Angles in radians, lengths in meters. Left out means as in the moment before. */
interface Moment {
  /** 0 when it starts, 1 when they stand again. */
  at: number;
  /** Turning over forward, around the way up, to the side, and around the own body. */
  pitch?: number;
  yaw?: number;
  roll?: number;
  twist?: number;
  /** How high the hips are above the snow. */
  hip?: number;
  low?: number;
  /** 0 to 1: arms and legs thrown about. */
  flail?: number;
  /** 0 to 1: how much the feet are where the next three say, instead of below the body: how far ahead of the hips, how high above the snow, and how far the skis point up. */
  set?: number;
  ahead?: number;
  high?: number;
  point?: number;
}
interface Kind {
  /** How many skis come off. */
  loses: number;
  /** For a snowboard, too. */
  board: boolean;
  moments: Moment[];
}

const TURN = Math.PI * 2;
const HIP = 0.9;
/** The way back onto the feet from sitting, and from lying on the side. */
const RISE: Moment[] = [{ at: 0.88, hip: 0.5, low: 0.9, flail: 0.1 }, { at: 1, hip: HIP, low: 0.2, flail: 0, set: 0 }];

/** All the ways to go down. Only the moments are written here; everything between them is made up. */
export const FALLS = {
  /** Onto the seat, sliding along with the skis in front. */
  sit: { loses: 0, board: true, moments: [
    { at: 0.1, pitch: -0.35, hip: 0.6, flail: 0.9, low: 0.4, ahead: 0.45, high: 0.08, point: 0.35, set: 0.5 }, { at: 0.2, pitch: -0.75, hip: 0.2, flail: 0.7, set: 1, ahead: 0.62, high: 0.2, point: 0.5 },
    { at: 0.34, pitch: -0.95, yaw: 0.3, high: 0.1, point: 0.15, flail: 0.5 }, { at: 0.72, pitch: -0.6, yaw: 0.45, high: 0.02, point: 0, flail: 0.1 }, { at: 0.88, pitch: 0.2, yaw: 0.2, hip: 0.42, set: 0.8, ahead: 0.15, flail: 0 }, { at: 1, pitch: 0, yaw: 0, hip: HIP, low: 0.2, set: 0 },
  ] },
  /** Down on one hip, skis across the slope. */
  side: { loses: 0, board: true, moments: [
    { at: 0.09, roll: 0.6, yaw: 0.4, hip: 0.65, flail: 0.6, low: 0.4 }, { at: 0.18, roll: 1.35, yaw: 0.9, hip: 0.22, flail: 0.7 }, { at: 0.24, roll: 1.2, hip: 0.28 }, { at: 0.32, roll: 1.45, yaw: 1.3, hip: 0.2, flail: 0.35, low: 0.55 },
    { at: 0.7, roll: 1.4, yaw: 1.55, flail: 0.05 }, { ...RISE[0], roll: 0.5, yaw: 1 }, { ...RISE[1], roll: 0, yaw: 0 },
  ] },
  /** Flat on the back with the legs in the air. */
  back: { loses: 0, board: true, moments: [
    { at: 0.08, pitch: -0.5, hip: 0.85, flail: 1 }, { at: 0.19, pitch: -1.45, hip: 0.24, set: 0.9, ahead: 0.5, high: 0.75, point: 1.2 }, { at: 0.3, pitch: -1.6, hip: 0.18, high: 0.95, point: 1.45, flail: 0.8 },
    { at: 0.46, pitch: -1.5, high: 0.45, point: 0.7, ahead: 0.65, flail: 0.4 }, { at: 0.7, pitch: -1.35, high: 0.04, point: 0, ahead: 0.6, set: 1, flail: 0.05 }, { at: 0.88, pitch: -0.1, hip: 0.4, ahead: 0.2, low: 0.8 }, { at: 1, pitch: 0, hip: HIP, low: 0.2, set: 0, flail: 0 },
  ] },
  /** Around like a turtle, down the hill on the back. */
  spin: { loses: 0, board: true, moments: [
    { at: 0.1, roll: 0.5, pitch: -0.5, yaw: 0.9, hip: 0.55, flail: 0.8 }, { at: 0.2, roll: 0.3, pitch: -1.4, yaw: 3, hip: 0.2, set: 1, ahead: 0.5, high: 0.5, point: 0.75, flail: 1 }, { at: 0.4, roll: 0, yaw: 7.4, high: 0.42, flail: 0.8 },
    { at: 0.62, yaw: 10.8, high: 0.2, point: 0.3, flail: 0.4 }, { at: 0.76, pitch: -1.1, yaw: 12, high: 0.03, point: 0, flail: 0.1 }, { at: 0.89, pitch: 0, hip: 0.45, yaw: TURN * 2, ahead: 0.15, low: 0.8 }, { at: 1, pitch: 0, hip: HIP, low: 0.2, set: 0, flail: 0 },
  ] },
  /** Face first, on the stomach, with the skis kicked up behind. */
  belly: { loses: 0, board: false, moments: [
    { at: 0.08, pitch: 0.55, hip: 0.85, flail: 0.8 }, { at: 0.18, pitch: 1.42, hip: 0.31, set: 0.9, ahead: -0.5, high: 0.6, point: 2.6, flail: 1 }, { at: 0.28, pitch: 1.46, hip: 0.28, high: 0.75, point: 2.2, set: 1, flail: 0.7 }, { at: 0.4, pitch: 1.5, high: 0.5, point: 2.8 },
    { at: 0.66, pitch: 1.5, high: 0.45, point: 2.9, flail: 0.15 }, { at: 0.78, pitch: 1.2, roll: 0.7, yaw: 0.5, hip: 0.3, set: 0.4 }, { at: 0.9, pitch: 0.5, roll: 0.3, hip: 0.5, set: 0, low: 0.8 }, { at: 1, pitch: 0, roll: 0, yaw: 0, hip: HIP, low: 0.2, flail: 0 },
  ] },
  /** Over the tips, all the way around, and onto the seat. */
  somersault: { loses: 1, board: true, moments: [
    { at: 0.07, pitch: 0.7, hip: 1.05, flail: 0.7, low: 0.5 }, { at: 0.18, pitch: 2.7, hip: 1.25, low: 1, flail: 0.5 }, { at: 0.29, pitch: 4.9, hip: 0.7, flail: 0.9 }, { at: 0.36, pitch: 5.35, hip: 0.22, set: 1, ahead: 0.55, high: 0.35, point: 0.6 },
    { at: 0.43, pitch: 5.1, hip: 0.3, flail: 0.7 }, { at: 0.5, hip: 0.2, yaw: 0.4, high: 0.1, point: 0.1 }, { at: 0.74, pitch: 5.6, yaw: 0.5, high: 0.02, point: 0, flail: 0.1 }, { at: 0.88, pitch: 6.3, hip: 0.42, ahead: 0.15 }, { at: 1, pitch: TURN, yaw: 0, hip: HIP, low: 0.2, set: 0, flail: 0 },
  ] },
  /** Sideways over hands and feet, and down on the hip. */
  cartwheel: { loses: 1, board: true, moments: [
    { at: 0.07, roll: 0.7, hip: 0.95, flail: 1 }, { at: 0.17, roll: 3, hip: 1.2, yaw: 0.5 }, { at: 0.28, roll: 5.3, hip: 0.95, yaw: 1 }, { at: 0.37, roll: 7.5, hip: 0.3, yaw: 1.5, flail: 0.8 }, { at: 0.43, roll: 7.3, hip: 0.4 },
    { at: 0.5, roll: 7.7, hip: 0.2, yaw: 1.7, flail: 0.4 }, { at: 0.74, flail: 0.05 }, { ...RISE[0], roll: 6.8, yaw: 0.8 }, { ...RISE[1], roll: TURN, yaw: 0 },
  ] },
  /** Rolling down the hill like a log, without skis. */
  roll: { loses: 2, board: false, moments: [
    { at: 0.08, roll: 0.8, pitch: 0.3, hip: 0.75, flail: 0.9, low: 0 }, { at: 0.17, roll: 1.5, pitch: 0, hip: 0.32, twist: 1.2, yaw: 0.6, flail: 0.5 }, { at: 0.28, hip: 0.42, twist: 4.6, yaw: 1.2 }, { at: 0.4, hip: 0.27, twist: 8.6, yaw: 1.55 },
    { at: 0.54, hip: 0.24, twist: 11.9 }, { at: 0.66, hip: 0.2, twist: TURN * 2, flail: 0.2 }, { at: 0.75, flail: 0 }, { ...RISE[0], roll: 0.6, yaw: 0.8 }, { ...RISE[1], roll: 0, yaw: 0 },
  ] },
} satisfies Record<string, Kind>;
export type FallKind = keyof typeof FALLS;
export const FALL_KINDS = Object.keys(FALLS) as FallKind[];

/** What made somebody fall: a thing in the way, another person, a jump that went wrong, or edges that let go in a turn. */
export type Reason = 'thing' | 'person' | 'landing' | 'edge';
/** Which falls can happen. Whoever hits a thing is thrown back from it and never goes over or through it. */
const fitting = (reason: Reason, speed: number): FallKind[] =>
  reason === 'thing' ? ['sit', 'side', 'back', 'spin']
  : speed < 11 ? ['sit', 'side', 'belly', 'back']
  : reason === 'edge' ? ['side', 'spin', 'cartwheel', 'roll']
  : reason === 'person' ? ['side', 'spin', 'belly', 'somersault', 'cartwheel', 'roll']
  : ['somersault', 'cartwheel', 'roll', 'belly', 'spin', 'side'];

/** `luck` is from 0 to 1. It is never the same one as `last`. */
export function pickFall(reason: Reason, speed: number, board: boolean, luck: number, last: FallKind | null): FallKind {
  const all = fitting(reason, speed).filter(k => k !== last && (!board || FALLS[k].board));
  return all[Math.min(all.length - 1, Math.floor(luck * all.length))];
}

type Shape = Required<Omit<Moment, 'at'>>;
const STANDING: Shape = { pitch: 0, yaw: 0, roll: 0, twist: 0, hip: HIP, low: 0.2, flail: 0, set: 0, ahead: 0, high: 0, point: 0 };
const NAMES = Object.keys(STANDING) as (keyof Shape)[];

/** Every moment with all of its values. */
const FULL = Object.fromEntries(
  FALL_KINDS.map(kind => {
    let before: Shape & { at: number } = { ...STANDING, at: 0 };
    return [kind, [before, ...FALLS[kind].moments.map((m: Moment) => (before = { ...before, ...m }))]];
  }),
) as Record<FallKind, (Shape & { at: number })[]>;

/** How somebody lies there at `at` (0 to 1) of a fall. In between it goes smoothly, without stopping at each moment. */
export function shapeOf(kind: FallKind, at: number): Shape {
  const list = FULL[kind];
  const i = Math.max(1, list.findIndex(m => m.at >= Math.min(1, Math.max(0, at))));
  const [a, b] = [list[i - 1], list[i]];
  const span = b.at - a.at;
  const f = Math.min(1, Math.max(0, (at - a.at) / span));
  const slope = (k: number, name: keyof Shape) => {
    const [p, m, n] = [list[k - 1], list[k], list[k + 1]];
    // Turning back, or the end: it comes to rest there.
    if (!p || !n || (m[name] - p[name]) * (n[name] - m[name]) <= 0) return 0;
    const [s, t] = [(m[name] - p[name]) / (m.at - p.at), (n[name] - m[name]) / (n.at - m.at)];
    return (2 * s * t) / (s + t);
  };
  const out = {} as Shape;
  for (const name of NAMES) {
    const [f2, f3] = [f * f, f * f * f];
    out[name] = a[name] * (2 * f3 - 3 * f2 + 1) + slope(i - 1, name) * span * (f3 - 2 * f2 + f) + b[name] * (3 * f2 - 2 * f3) + slope(i, name) * span * (f3 - f2);
  }
  return out;
}

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const around = (axis: THREE.Vector3, angle: number) => new THREE.Quaternion().setFromAxisAngle(axis, angle);

/** Parts of the body, and how far their middle stays above the snow. In meters. */
const BODY: [spot: THREE.Vector3, room: number][] = [[new THREE.Vector3(0, HIP, -0.1), 0.13], [new THREE.Vector3(0, 1.25, 0.05), 0.12], [new THREE.Vector3(0, 1.5, 0.2), 0.09]];

/** The pose of a fall. `side` is 1 or -1, `heading` where they were going, and `normal` points away from the slope. The spot is where the feet would be, in meters. */
export function fallPose(kind: FallKind, at: number, side: number, heading: number, normal: THREE.Vector3, size: number): { turn: THREE.Quaternion; offset: THREE.Vector3; stance: Pick<Stance, 'low' | 'lean' | 'flail' | 'legs' | 'fall'> } {
  const s = shapeOf(kind, at);
  const own = around(X, s.pitch).multiply(around(Z, s.roll * side)).multiply(around(Y, s.twist * side));
  const base = new THREE.Quaternion().setFromUnitVectors(Y, normal).multiply(around(Y, heading + s.yaw * side));
  const turn = base.clone().multiply(own);
  const middle = new THREE.Vector3(0, HIP, -0.1);
  // The hips stay above the spot, whichever way the body turns around them.
  const offset = new THREE.Vector3(0, s.hip, 0).applyQuaternion(base).sub(middle.clone().applyQuaternion(turn)).multiplyScalar(size);
  // Hips, chest and head press into the snow a little, but never go under it.
  const deepest = Math.max(0, ...BODY.map(([spot, room]) => room - spot.clone().applyQuaternion(turn).dot(normal) - offset.dot(normal) / size));
  offset.addScaledVector(normal, deepest * size);
  const back = own.clone().invert();
  const legs = s.set > 0.01 ? { set: Math.min(1, s.set), at: new THREE.Vector3(0, s.high - s.hip, s.ahead).applyQuaternion(back).add(middle), turn: back.clone().multiply(around(X, -s.point)) } : undefined;
  return { turn, offset, stance: { low: s.low, lean: 0, flail: Math.max(0, s.flail), legs, fall: at } };
}
