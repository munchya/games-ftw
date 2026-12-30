import { STRIDE } from '../data/trail';
import type { Strider } from '../sim/stride';
import { el, setText } from './dom';

/** What a cross-country skier should do now. */
export type Lesson = 'legs' | 'hill' | 'bend' | 'tuck' | 'tired';

/** Downhill begins at the first grade and ends at the second, and tired legs need this much energy back, so the advice doesn't flicker. */
const DOWN = { from: -0.02, until: -0.008 };
const RESTED = 0.06;
/** Uphill begins and ends at these grades. */
const UP = { from: 0.045, until: 0.03 };

export function lessonFor({ energy, ride, bend }: { energy: number; ride: { climb: number }; bend?: unknown }, was: Lesson | null): Lesson {
  if (bend) return 'bend';
  if (ride.climb < (was === 'tuck' ? DOWN.until : DOWN.from)) return 'tuck';
  if (energy < STRIDE.tired + (was === 'tired' ? RESTED : 0)) return 'tired';
  return ride.climb > (was === 'hill' ? UP.until : UP.from) ? 'hill' : 'legs';
}

const TEXT = {
  legs: ['Tap in turn, in a calm rhythm', 'Each time a side lights up'],
  hill: ['Uphill: quicker, shorter steps', 'Follow the lights'],
  bend: ['Sharp bend: tap the inside leg', 'Again and again, until you are around'],
  tired: ['Bar orange? Follow someone', 'Or crouch downhill to rest'],
  tracks: ['Change tracks', 'Right behind someone you save energy'],
  sprint: ['Sprint, a few seconds', 'Takes a lot of energy'],
  tuck: ['Downhill: hold to crouch and rest', 'Elsewhere both arms push, but slower'],
} as const;

/** How cross-country skiing works, on the screen all the time. What helps right now lights up. */
export class LessonCard {
  readonly node = el('section', 'lesson');
  private readonly start = el('p');
  private readonly rows: Record<'legs' | 'tracks' | 'sprint' | 'tuck', HTMLElement>;
  /** What the legs should do, which changes with the trail. */
  private readonly words: HTMLElement;
  private readonly small: HTMLElement;
  private readonly sides = { left: el('kbd'), right: el('kbd') };
  private readonly tracks = [el('kbd'), el('kbd')];
  private readonly dash = el('kbd');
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
    this.rows = { legs: row([this.sides.left, this.sides.right], TEXT.legs), tracks: row(this.tracks, TEXT.tracks), sprint: row([this.dash], TEXT.sprint), tuck: row([this.pole], TEXT.tuck) };
    this.words = el('span');
    this.small = el('small');
    this.rows.legs.lastElementChild!.replaceChildren(this.words, this.small);
    this.node.setAttribute('aria-label', 'How to ski');
    this.node.append(el('h2', '', 'How to ski'), this.start, this.rows.legs, this.rows.tracks, this.rows.sprint, this.rows.tuck, this.more);
    this.more.append(this.brake, el('span', '', 'Brake'), ...['R', 'Again', 'Esc', 'Stop'].map((text, i) => el(i % 2 ? 'span' : 'kbd', '', text)));
    this.node.hidden = true;
  }

  show(strider: Strider, touch: boolean, starting: boolean): void {
    this.now = lessonFor(strider, this.now);
    const { now } = this;
    this.rows.legs.classList.toggle('now', !starting && now !== 'tuck');
    this.rows.tuck.classList.toggle('now', !starting && now === 'tuck');
    this.rows.tracks.classList.toggle('now', !starting && strider.drafting);
    this.rows.sprint.classList.toggle('now', !starting && strider.sprinting > 0);
    const [words, small] = TEXT[now === 'tuck' ? 'legs' : now];
    setText(this.words, words);
    setText(this.small, small);
    const turn = !starting && strider.ready && now !== 'tuck';
    this.sides.left.classList.toggle('now', turn && strider.next < 0);
    this.sides.right.classList.toggle('now', turn && strider.next > 0);
    setText(this.tracks[0], touch ? 'Swipe' : 'A');
    setText(this.tracks[1], 'D');
    this.tracks[1].hidden = touch;
    setText(this.dash, touch ? 'Sprint' : 'Space');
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
