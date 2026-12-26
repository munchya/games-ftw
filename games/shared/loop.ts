const MAX_FRAME_SECONDS = 0.25;

/** Turns real frames into fixed game steps. */
export class Loop {
  paused = false;
  speed = 1;
  private last: number | null = null;
  private owed = 0;

  constructor(
    private readonly step: () => void,
    private readonly stepSeconds = 1 / 60,
  ) {}

  frame(nowMs: number): void {
    // The cap stops a hidden or stalled tab from fast-forwarding the game.
    const elapsed = this.last === null ? 0 : Math.min((nowMs - this.last) / 1000, MAX_FRAME_SECONDS);
    this.last = nowMs;
    if (this.paused) return;
    this.owed += elapsed * this.speed;
    while (this.owed >= this.stepSeconds) {
      this.owed -= this.stepSeconds;
      this.step();
    }
  }
}
