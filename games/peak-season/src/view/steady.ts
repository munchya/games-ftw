/** Keeps someone skiing at the same height in the picture. The eye moves up and down with them, and only what it sees changes softly. */
export class Steady {
  private above: number | null = null;
  private down = 0;

  /** `y` is where the feet are, `vy` how fast they rise, and `above` how far over them the eye wants to be. Returns its height, and how far down it looks. */
  step({ y, vy, above }: { y: number; vy: number; above: number }, seconds: number): { eye: number; down: number } {
    const down = Math.min(3.4, Math.max(-1.5, -vy * 0.2));
    if (this.above === null) [this.above, this.down] = [above, down];
    this.above += (above - this.above) * (1 - Math.exp(-seconds * 9));
    this.down += (down - this.down) * (1 - Math.exp(-seconds * 3));
    return { eye: y + this.above, down: this.down };
  }
}
