/** How quickly legs and arms catch up with a stroke, each second. */
const CATCH = 16;

/** Legs (or both arms) that follow the strokes of a skier. A stroke may begin before the last one is over; they never jump there, they hurry. */
export class Legs {
  /** Strokes so far, with the part of the one going on now. Before the first one the last one is over. */
  private at = 1;
  private strokes = 0;

  /** From 0 to 1 one leg pushes, and up to 2 it comes back. */
  get phase(): number {
    return (this.at % 1) * 2;
  }
  /** Which one pushes: -1 is the left one, which is always the first. */
  get side(): -1 | 1 {
    return Math.floor(this.at) % 2 ? -1 : 1;
  }

  /** `strokes` counts them, and `phase` is that of the last one. When it grows by two, the same leg goes on after a glide, in which both stand still. */
  step(strokes: number, phase: number, seconds: number): void {
    if (strokes - this.strokes === 2) this.at++;
    this.strokes = strokes;
    const goal = strokes + Math.min(2, phase) / 2;
    this.at += (goal - this.at) * (1 - Math.exp(-seconds * CATCH));
  }
}

/** The same for someone who moves in an even rhythm: `strokes` may be any number. */
export const strideAt = (strokes: number): { phase: number; side: -1 | 1 } => ({ phase: (((strokes % 1) + 1) % 1) * 2, side: Math.abs(Math.floor(strokes)) % 2 ? -1 : 1 });
