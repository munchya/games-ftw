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

/** Where the eye stands behind someone skiing, in meters. */
export interface Stand {
  back: number;
  /** Over their feet, at least. */
  above: number;
  /** Over the snow it stands on, at least. The hill rises behind them, so this is what counts on a steep one. */
  clear: number;
  /** How far ahead of them it looks. */
  ahead: number;
}

/** Low and close while they wait at the start, then high enough to see the course over their head. `press` is how hard a turn presses and `show` how much there is to see in the air, 0 to 1. */
export function standBehind(speed: number, press: number, show: number): Stand {
  const off = Math.min(1, speed / 10);
  return { back: 5.6 - off * 0.6 + show * 1.6 - press * 0.5, above: 2.45 + off * 0.6 - press * 0.15, clear: 1.25 + off * 1.45 - press * 0.15, ahead: 7 + off * 3.5 };
}
