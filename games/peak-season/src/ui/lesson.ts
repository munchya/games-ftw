import { STRIDE } from '../data/trail';
import type { Strider } from '../sim/stride';
import { el, setText } from './dom';

/** What a cross-country skier should do now. */
export type Lesson = 'legs' | 'tuck' | 'tired';

/** Downhill begins at the first grade and ends at the second, and tired legs need this much energy back, so the advice doesn't flicker. */
const DOWN = { from: -0.02, until: -0.008 };
const RESTED = 0.06;

export function lessonFor({ energy, ride }: { energy: number; ride: { climb: number } }, was: Lesson | null): Lesson {
  if (ride.climb < (was === 'tuck' ? DOWN.until : DOWN.from)) return 'tuck';
  return energy < STRIDE.tired + (was === 'tired' ? RESTED : 0) ? 'tired' : 'legs';
}

const TEXT = {
  legs: ['Tap in turn, in a calm rhythm', 'Each time a side lights up'],
  tuck: ['Downhill: hold to crouch and rest', 'Elsewhere both arms push, but slower'],
  tired: ['Bar orange? Tap more slowly', 'Downhill you rest best'],
} as const;

/** How cross-country skiing works, on the screen all the time. What helps right now lights up. */
export class LessonCard {
  readonly node = el('section', 'lesson');
  private readonly start = el('p');
  private readonly rows: Record<Lesson, HTMLElement>;
  private readonly sides = { left: el('kbd'), right: el('kbd') };
  private readonly pole = el('kbd');
  private readonly brake = el('kbd');
  private readonly more = el('p', 'lesson-more');
  private now: Lesson | null = null;

  constructor() {
    const row = (keys: HTMLElement[], [text, small]: readonly [string, string]) => {
      const node = el('div', 'lesson-row');
      const head = el('span', 'keys');
      head.append(...keys);
      const words = el('span', '', text);
      words.append(el('small', '', small));
      node.append(head, words);
      return node;
    };
    const bar = el('i');
    this.rows = { legs: row([this.sides.left, this.sides.right], TEXT.legs), tuck: row([this.pole], TEXT.tuck), tired: row([bar], TEXT.tired) };
    this.node.setAttribute('aria-label', 'How to ski');
    this.node.append(el('h2', '', 'How to ski'), this.start, this.rows.legs, this.rows.tuck, this.rows.tired, this.more);
    this.more.append(this.brake, el('span', '', 'Brake'), ...['R', 'Again', 'Esc', 'Stop'].map((text, i) => el(i % 2 ? 'span' : 'kbd', '', text)));
    this.node.hidden = true;
  }

  show(strider: Strider, touch: boolean, starting: boolean): void {
    this.now = lessonFor(strider, this.now);
    for (const [name, row] of Object.entries(this.rows)) row.classList.toggle('now', !starting && name === this.now);
    const turn = !starting && strider.ready && this.now !== 'tuck';
    this.sides.left.classList.toggle('now', turn && strider.side > 0);
    this.sides.right.classList.toggle('now', turn && strider.side < 0);
    setText(this.sides.left, touch ? 'Left' : '←');
    setText(this.sides.right, touch ? 'Right' : '→');
    setText(this.pole, touch ? 'Double pole' : '↑');
    setText(this.brake, touch ? 'Brake' : '↓');
    this.more.hidden = touch;
    this.start.hidden = !starting;
    this.node.classList.toggle('starting', starting);
    setText(this.start, touch ? 'Start: tap at “Go!”, then each time the bar turns yellow.' : 'Start: press ↑ at “Go!”, then each time the bar turns yellow.');
  }
}
