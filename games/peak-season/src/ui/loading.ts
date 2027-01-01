import { el } from './dom';
import { type Pic, photo } from './pics';

/** Milliseconds between two pictures from which on the game counts as running again, how many of those it takes, and the longest wait for them. */
const SMOOTH = 120;
const ENOUGH = 2;
const PATIENCE = 3000;

/** Tells when the first slow pictures are over. */
export class Settling {
  private first: number | null = null;
  private last = 0;
  private smooth = 0;

  /** Once for each picture, with the time in milliseconds. */
  step(now: number): boolean {
    this.first ??= this.last = now;
    if (now > this.last) this.smooth = now - this.last < SMOOTH ? this.smooth + 1 : 0;
    this.last = now;
    return this.smooth >= ENOUGH || now - this.first > PATIENCE + SMOOTH;
  }
}

/** Covers the screen while a ride gets ready. The page stands still meanwhile, so everything has to be on the screen before that. */
export class LoadingScreen {
  readonly node = el('div', 'loading');
  private readonly pic: HTMLImageElement;

  constructor(title: string, pic: Pic) {
    this.node.setAttribute('role', 'status');
    this.pic = photo(pic);
    this.pic.decoding = 'sync';
    const words = el('div', 'loading-words');
    const bar = el('div', 'loading-bar');
    bar.append(el('i'));
    words.append(el('strong', '', title), el('p', '', 'Getting the mountain ready. This can take a few seconds.'), bar);
    this.node.append(this.pic, words);
  }

  /** Resolves once the player can see it. */
  async shown(): Promise<void> {
    // A slow connection must not hold up the ride for a photo.
    await Promise.race([this.pic.decode().catch(() => undefined), new Promise(done => setTimeout(done, 300))]);
    const picture = () => new Promise(done => requestAnimationFrame(done));
    await picture();
    await picture();
    // After the second one is painted, not before.
    await new Promise(done => setTimeout(done));
  }

  leave(): void {
    this.node.classList.add('gone');
    setTimeout(() => this.node.remove(), 300);
  }
}
