import type { GuestKind } from '../data/guests';

/** How someone holds themselves in a turn. Everything is in meters and radians, and positive in a turn to the right. */
export interface Carve {
  /** Of the legs, at most 0.8, or 1.1 while the edges bite. */
  lean: number;
  /** How far the hips move from the line of travel into the turn. */
  hips: number;
  /** How far the feet swing out to the other side, at most 0.35. */
  feet: number;
  /** How much straighter than the legs the upper body stays. */
  upright: number;
  /** How far the chest stays turned from the skis toward the way they go. */
  counter: number;
  /** How deep they stand: 1 is as deep as in a full turn, and a carved one is deeper. Knees stay bent from one turn to the next, so the head keeps its height. */
  flex: number;
  /** How much the edges bite, 0 to 1: the inside hand reaches for the snow. */
  cut?: number;
  /** The inside pole touching the snow: 1 is the right one. */
  plant: { side: -1 | 1; part: number; /** How much of this movement is left after a change of mind, 0 to 1. */ much: number } | null;
}
export interface Steering {
  /** From -1, full left, to 1. */
  edge: number;
  /** Meters a second. */
  speed: number;
  /** The angle between the skis and the way they go. */
  drift: number;
  air: boolean;
  tucked: boolean;
  /** How much the edges bite, 0 to 1. */
  cut?: number;
  /** Meters to the next gate, or Infinity without a course. */
  gate: number;
}

export const MOST = 0.8;
/** And how much deeper on edges that bite. */
const DEEPER = 0.3;
/** Meters from the feet to the hips, as far as leaning is concerned. */
const LEGS = 0.8;
/** Seconds the parts of the body take to follow: the feet lead, then the hips, then the chest. */
const TAKES = { feet: 0.12, hips: 0.17, chest: 0.2 };
/** Of the way between hips and feet, the part that the feet move. */
const FEET = 0.35;
/** How much of the legs' lean the chest takes on: it tips into the turn as well, but stays more upright. */
const CHEST = 0.64;
const GATE = { feet: 0.12, near: 6, far: 16 };
/** Seconds that a pole touches the snow, and the least between two times. */
const PLANT = { long: 0.42, pause: 0.45, fade: 0.25 };
/** How far the chest turns from the skis at most. */
const TWIST = 0.9;

/** Follows a goal without overshooting. It is worked out exactly, so it doesn't matter how long a step takes. */
class Spring {
  value = 0;
  private speed = 0;
  private readonly rate: number;
  constructor(takes: number) {
    this.rate = 2 / takes;
  }
  step(goal: number, seconds: number): number {
    const { rate } = this;
    const off = this.value - goal;
    const push = this.speed + rate * off;
    const fade = Math.exp(-rate * seconds);
    this.value = goal + (off + push * seconds) * fade;
    this.speed = (this.speed - rate * push * seconds) * fade;
    return this.value;
  }
  limit(most: number): void {
    if (Math.abs(this.value) <= most) return;
    this.value = Math.sign(this.value) * most;
    this.speed = 0;
  }
}

/** Turns steering into the movement of a skier: the whole body tips into the turn, the legs more than the chest. */
export class Carver {
  private readonly feet = new Spring(TAKES.feet);
  private readonly hips = new Spring(TAKES.hips);
  private readonly roll = new Spring(TAKES.chest);
  private readonly bite = new Spring(0.3);
  private readonly counter = new Spring(TAKES.chest);
  /** How much they have been turning lately, 0 to 1. */
  private busy = 0;
  private turning = 0;
  private since = Infinity;
  /** The hand that sets the pole, and how much it does so. */
  private hand: -1 | 1 = 1;
  private much = 0;

  step({ edge, speed, drift, air, tucked, gate, cut = 0 }: Steering, seconds: number): Carve {
    const { feet, hips, roll, counter } = this;
    const fast = Math.min(1, (Math.max(0, speed) / 15) ** 1.25);
    const goal = air ? 0 : Math.max(-1, Math.min(1, edge)) * fast * (MOST + DEEPER * cut) * (tucked ? 0.8 : 1);
    const apart = Math.sin(goal) * LEGS;
    // Poles stand where the feet want to go, so close to a gate the hips move more instead.
    const room = GATE.feet + (0.35 - GATE.feet) * Math.min(1, Math.max(0, (gate - GATE.near) / (GATE.far - GATE.near)));
    const out = Math.sign(apart) * Math.min(Math.abs(apart) * FEET, room);
    feet.step(out, seconds);
    feet.limit(room);
    hips.step(apart - out, seconds);
    const lean = Math.asin(Math.max(-1, Math.min(1, (feet.value + hips.value) / LEGS)));
    roll.step(goal * CHEST, seconds);
    // Whoever slides backwards faces the other end of the skis' line, not over their own shoulder.
    const off = Math.asin(Math.max(-1, Math.min(1, Math.sin(drift))));
    counter.step(air ? 0 : Math.max(-TWIST, Math.min(TWIST, off * 0.75 + goal * 0.15)), seconds);
    counter.limit(TWIST);

    const deep = Math.abs(lean) / MOST;
    this.busy = Math.max(deep, this.busy * Math.exp(-seconds * 1.6));
    const side = Math.abs(edge) > 0.25 ? Math.sign(edge) : 0;
    this.since += seconds;
    if (side !== 0 && side !== this.turning) {
      this.turning = side;
      if (this.since > PLANT.long + PLANT.pause * 0.5 && speed > 5 && !air && !tucked) [this.since, this.hand, this.much] = [0, side as -1 | 1, 1];
    } else if (side === 0 && Math.abs(lean) < 0.05) this.turning = 0;
    // The same hand finishes what it began, or lets go of it softly.
    if (air || tucked || this.turning !== this.hand) this.much = Math.max(0, this.much - seconds / PLANT.fade);
    return {
      lean, hips: hips.value, feet: feet.value, upright: lean - roll.value, counter: counter.value,
      flex: this.busy, cut: this.bite.step(air ? 0 : cut, seconds),
      plant: this.since < PLANT.long && this.much > 0 ? { side: this.hand, part: this.since / PLANT.long, much: this.much } : null,
    };
  }
}

/** How far the legs of others tip, and how much they use their poles. */
const SKILL: Record<GuestKind, { lean: number; poles: boolean; quiet: number }> = {
  beginner: { lean: 0.13, poles: false, quiet: 0.2 },
  regular: { lean: 0.48, poles: true, quiet: 0.45 },
  expert: { lean: 0.7, poles: true, quiet: 0.5 },
};
const ROUND = Math.PI * 2;
/** For people on a fixed path, who swing from side to side with the sine of `phase`; to the right is positive. `much` is how much of a turn it is, 0 to 1. */
export function carveAt(phase: number, much: number, skill: GuestKind): Carve {
  const { lean: most, poles, quiet } = SKILL[skill];
  const p = ((phase % ROUND) + ROUND) % ROUND;
  // Farthest to the right they lean to the left. The hips follow a little later than the feet.
  const apart = Math.sin(most) * LEGS * much;
  const hips = -Math.sin(p - 0.5) * apart * (1 - FEET);
  const feet = Math.max(-0.35, Math.min(0.35, -Math.sin(p + 0.12) * apart * FEET));
  const lean = Math.asin((hips + feet) / LEGS);
  // A turn to the right begins in the middle of the way from right to left, and one to the left half a round later.
  const [right, left] = [p - Math.PI + 0.1, (p + 0.1) % ROUND];
  const begun = right >= 0 && right < 0.75 ? { side: 1 as const, part: right / 0.75, much: 1 } : left < 0.75 ? { side: -1 as const, part: left / 0.75, much: 1 } : null;
  return {
    lean, hips, feet, upright: lean * quiet, counter: (Math.cos(p) * 0.3 * quiet + lean * 0.15) * much,
    flex: much * (most / MOST), plant: poles && much > 0.3 ? begun : null,
  };
}
