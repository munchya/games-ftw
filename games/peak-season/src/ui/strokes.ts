export type Side = 'left' | 'right';

/** Turns keys and fingers into strokes of the legs: one for each press, however long it is held. */
export class Strokes {
  private readonly held = new Set<Side>();
  /** Pressed since somebody last asked. */
  private readonly fresh = new Set<Side>();
  private last: Side | null = null;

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

  /** What was pressed since the last question. Of both at once, only the one that was not last counts. */
  take(): { left: boolean; right: boolean } {
    const side = this.fresh.size > 1 ? (this.last === 'left' ? 'right' : 'left') : ([...this.fresh][0] ?? null);
    this.fresh.clear();
    this.last = side ?? this.last;
    return { left: side === 'left', right: side === 'right' };
  }
}
