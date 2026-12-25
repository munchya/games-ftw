import { STEP } from '../sim/game';

const MAX_FRAME_SECONDS = 0.25;

/** Turns real frames into fixed game steps. */
export class Loop {
  paused = false;
  speed: 1 | 2 = 1;
  private last: number | null = null;
  private owed = 0;

  constructor(private readonly step: () => void) {}

  frame(nowMs: number): void {
    // The cap stops a hidden or stalled tab from fast-forwarding the game.
    const elapsed = this.last === null ? 0 : Math.min((nowMs - this.last) / 1000, MAX_FRAME_SECONDS);
    this.last = nowMs;
    if (this.paused) return;
    this.owed += elapsed * this.speed;
    while (this.owed >= STEP) {
      this.owed -= STEP;
      this.step();
    }
  }
}
