export type Side = 'left' | 'right';

/** Turns keys and fingers into strokes of the legs: one for each press, however long it is held. */
export class Strokes {
  private readonly held = new Set<Side>();
  /** Pressed since somebody last asked. */
  private readonly fresh = new Set<Side>();

  press(side: Side): void {
    if (!this.held.has(side)) this.fresh.add(side);
    this.held.add(side);
  }

  release(side: Side): void {
    this.held.delete(side);
  }

  clear(): void {
    this.held.clear();
    this.fresh.clear();
  }

  /** What was pressed since the last question. */
  take(): { left: boolean; right: boolean } {
    const now = { left: this.fresh.has('left'), right: this.fresh.has('right') };
    this.fresh.clear();
    return now;
  }
}
