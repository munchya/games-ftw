const CLICK_PIXELS = 5;

interface Pixel {
  x: number;
  y: number;
}

/** Tells clicks from camera drags, including drags that end where they began. */
export class ClickTracker {
  private start: Pixel | null = null;

  down(at: Pixel): void {
    this.start = at;
  }

  move(at: Pixel): void {
    if (this.start && Math.hypot(at.x - this.start.x, at.y - this.start.y) > CLICK_PIXELS) this.start = null;
  }

  /** Whether the press that just ended was a click. */
  up(at: Pixel): boolean {
    this.move(at);
    const clicked = this.start !== null;
    this.start = null;
    return clicked;
  }
}
