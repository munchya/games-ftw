export type Side = 'left' | 'right';

/** A finger that moves this many pixels swipes. One that hasn't after so many seconds taps. */
const SWIPE = { far: 26, wait: 0.07 };

/** Turns keys and fingers into strokes of the legs: one for each press, however long it is held. */
export class Strokes {
  private readonly held = new Set<Side>();
  /** Pressed since somebody last asked. */
  private readonly fresh = new Set<Side>();
  /** Fingers that may still turn out to swipe. */
  private readonly fingers = new Map<number, { side: Side; x: number; seconds: number; swiped: boolean }>();
  /** Swipes since somebody last asked: 1 is one to the right. */
  private swipes: (-1 | 1)[] = [];
  /** Seconds that the last tap waited to be known as one. */
  private waited = 0;

  press(side: Side): void {
    if (!this.held.has(side)) this.fresh.add(side);
    this.held.add(side);
  }

  release(side: Side): void {
    this.held.delete(side);
  }

  /** A finger on this side, `x` pixels from the left. A moment later it is a tap, unless it moves. */
  touch(id: number, side: Side, x: number): void {
    this.fingers.set(id, { side, x, seconds: 0, swiped: false });
  }

  move(id: number, x: number): void {
    const finger = this.fingers.get(id);
    if (!finger || finger.swiped || Math.abs(x - finger.x) < SWIPE.far) return;
    finger.swiped = true;
    this.swipes.push(x > finger.x ? 1 : -1);
  }

  lift(id: number): void {
    const finger = this.fingers.get(id);
    this.fingers.delete(id);
    if (finger && !finger.swiped && finger.seconds < SWIPE.wait) this.tap(finger.side, finger.seconds);
  }

  /** Time goes by: fingers that stay where they are tap. */
  step(seconds: number): void {
    for (const finger of this.fingers.values()) {
      const before = finger.seconds;
      finger.seconds += seconds;
      if (!finger.swiped && before < SWIPE.wait && finger.seconds >= SWIPE.wait) this.tap(finger.side, finger.seconds);
    }
  }

  private tap(side: Side, waited: number): void {
    this.fresh.add(side);
    this.waited = Math.max(this.waited, waited);
  }

  /** Which way fingers swiped since the last question. */
  takeSwipes(): (-1 | 1)[] {
    return this.swipes.splice(0);
  }

  clear(): void {
    this.fingers.clear();
    this.swipes = [];
    this.waited = 0;
    this.held.clear();
    this.fresh.clear();
  }

  /** What was pressed since the last question, and how many seconds ago if that was a finger. */
  take(): { left: boolean; right: boolean; ago?: number } {
    const now = { left: this.fresh.has('left'), right: this.fresh.has('right'), ...(this.waited > 0 ? { ago: this.waited } : {}) };
    this.waited = 0;
    this.fresh.clear();
    return now;
  }
}
