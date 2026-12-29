import { RACES } from '../data/race';
import { type Best, clockText, type Placed, type Race } from '../sim/race';
import type { Input, Ride } from '../sim/ride';
import { button, el, setText } from './dom';

type Action = 'left' | 'right' | 'tuck' | 'brake' | 'jump';
const KEYS: Record<string, Action> = {
  arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right', arrowup: 'tuck', w: 'tuck', arrowdown: 'brake', s: 'brake', ' ': 'jump',
};

/** Seconds the help stays, and how long fingers have to rest before the skier tucks. */
const HELP = 9;
const REST = 1.2;
/** Seconds that the difference to the best run stays. */
const SPLIT = 2.6;

/** What happened in a race that is over. */
export interface Result {
  race: Race;
  best: Best | null;
  /** Whether this run is the new best. */
  record: boolean;
  table: Placed[];
}

/** 1st, 2nd, 3rd, 4th. */
export const place = (n: number): string => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
const gap = (seconds: number): string => `${seconds < 0 ? '−' : '+'}${Math.abs(seconds).toFixed(2)}`;

export interface RideActions {
  again(): void;
  end(): void;
}

/** What the player sees and presses while skiing: small, so the mountain has the screen. */
export class RidePanel {
  readonly node = el('div', 'ride');
  private readonly held = new Set<Action>();
  /** Which half of the screen each finger or button holds. */
  private readonly fingers = new Map<number, Action>();
  private readonly speed = el('strong');
  private readonly more = el('span');
  private readonly help = el('p', 'ride-help');
  private readonly card = el('section', 'ride-card');
  private readonly result = el('p');
  private readonly pads = el('div', 'pads');
  private readonly title = el('h2');
  private readonly table = el('ol', 'race-table');
  private readonly clock = el('div', 'race-clock');
  private readonly watch = el('strong');
  private readonly gates = el('span');
  private readonly split = el('em');
  private readonly big = el('div', 'race-count');
  private readonly wrong = el('p', 'race-wrong');
  private touch = false;
  private steered = 0;
  private jumped = false;

  constructor(
    private readonly name: string,
    private readonly actions: RideActions,
  ) {
    const meter = el('div', 'ride-speed');
    meter.append(this.speed, el('small', '', 'km/h'), this.more);
    const stop = button('Stop skiing', actions.end, 'ride-stop');
    this.clock.append(this.watch, this.split, this.gates);
    this.clock.hidden = this.big.hidden = this.wrong.hidden = true;
    this.big.setAttribute('aria-live', 'assertive');
    this.wrong.setAttribute('role', 'alert');
    const row = el('div', 'actions');
    row.append(button('Again from the top', actions.again, 'main'), button('Back to the resort', actions.end));
    this.card.append(this.title, this.result, this.table, row);
    this.card.hidden = true;
    for (const [action, text] of [['brake', 'Brake'], ['jump', 'Jump']] as const) {
      const pad = button(text, () => undefined);
      const hold = (on: boolean) => (event: Event) => {
        event.preventDefault();
        if (on) this.press(action);
        else this.held.delete(action);
      };
      pad.addEventListener('pointerdown', hold(true));
      for (const end of ['pointerup', 'pointercancel', 'pointerleave']) pad.addEventListener(end, hold(false));
      this.pads.append(pad);
    }
    this.node.append(meter, stop, this.clock, this.help, this.big, this.wrong, this.pads, this.card);
  }

  private press(action: Action): void {
    if (action === 'jump' && !this.held.has('jump')) this.jumped = true;
    this.held.add(action);
  }

  /** Returns whether the key means something here. */
  key(key: string, down: boolean): boolean {
    const small = key.toLowerCase();
    const action = KEYS[small];
    if (action) {
      if (down) this.press(action);
      else this.held.delete(action);
      return true;
    }
    if (!down) return false;
    if (small === 'escape') this.actions.end();
    else if (small === 'r') this.actions.again();
    else return false;
    return true;
  }

  /** Holding the left or right half of the picture steers. */
  pointer(id: number, side: 'left' | 'right' | null, touch: boolean): void {
    if (touch) this.touch = true;
    if (side) this.fingers.set(id, side);
    else this.fingers.delete(id);
  }

  /** When the window loses the keyboard, nothing stays pressed. */
  release(): void {
    this.held.clear();
    this.fingers.clear();
  }

  input(seconds: number): Input {
    const sides = [...this.held, ...this.fingers.values()];
    const steer = (sides.includes('right') ? 1 : 0) - (sides.includes('left') ? 1 : 0);
    this.steered = steer || this.held.has('brake') ? 0 : this.steered + seconds;
    const jump = this.jumped;
    this.jumped = false;
    return { steer, tuck: this.held.has('tuck') || (this.touch && this.steered > REST), brake: this.held.has('brake'), jump };
  }

  restart(): void {
    this.card.hidden = true;
  }

  /** The clock of a race: `wait` is how many seconds are left until it starts. */
  racing(race: Race, best: Best | null, wait: number): void {
    const { course, next, missed, splits, time, done } = race;
    this.clock.hidden = false;
    setText(this.watch, clockText(time));
    this.watch.classList.toggle('void', missed !== null);
    setText(this.gates, done ? RACES[course.kind].name : course.gates[next].finish ? 'Finish' : `Gate ${next + 1} of ${course.gates.length - 1}`);
    const k = splits.length - 1;
    const compare = !done && missed === null && best && k >= 0 && time - splits[k] < SPLIT ? splits[k] - best.splits[k] : null;
    setText(this.split, compare === null ? '' : gap(compare));
    this.split.classList.toggle('behind', (compare ?? 0) > 0);
    const text = wait > 0 ? `${Math.ceil(wait)}` : time < 0.9 && !done ? 'Go!' : '';
    this.big.hidden = !text;
    setText(this.big, text);
    this.wrong.hidden = missed === null || done;
    if (missed !== null) setText(this.wrong, `Gate ${missed} missed. This run doesn’t count.${this.touch ? '' : ' R starts again.'}`);
  }

  /** The end of a race. */
  raced({ race, best, record, table }: Result, { top, falls }: Ride): void {
    const { missed, time, course } = race;
    const fell = falls ? `, ${falls} ${falls === 1 ? 'fall' : 'falls'}` : '';
    const rank = table.findIndex(p => p.you) + 1;
    if (missed !== null) {
      setText(this.title, 'Disqualified');
      const what = course.gates[missed - 1].finish ? 'You went around the finish' : `You missed gate ${missed}`;
      setText(this.result, `${what}, so ${clockText(time)} doesn’t count.${best ? ` Your best is still ${clockText(best.time)}.` : ''}`);
    } else {
      setText(this.title, `${RACES[course.kind].name}: ${clockText(time)}`);
      setText(this.result, `${rank ? `${place(rank)} of ${table.length}. ` : ''}Up to ${Math.round(top * 3.6)} km/h${fell}.${record ? ' Your best run here!' : best ? ` ${gap(time - best.time)} to your best.` : ''}`);
    }
    // The podium, and the player with the one just ahead of them.
    const shown = table.map((p, i) => ({ ...p, n: i + 1 })).filter(({ n }) => n <= 3 || n === rank || n === rank - 1);
    this.table.replaceChildren(...shown.map(({ n, name, from, time: t, you }) => {
      const line = el('li', you ? 'you' : '');
      line.append(el('span', '', `${n}`), el('span', '', from ? `${name} (${from})` : name), el('span', '', n === 1 ? clockText(t) : gap(t - table[0].time)));
      return line;
    }));
    this.table.hidden = missed !== null || shown.length === 0;
    this.card.hidden = false;
  }

  /** The bottom of the slope. The ride can simply go on. */
  finish({ time, top, falls }: Ride): void {
    setText(this.title, `${this.name} done`);
    this.table.hidden = true;
    const [minutes, seconds] = [Math.floor(time / 60), Math.floor(time % 60)];
    setText(this.result, `${minutes}:${`${seconds}`.padStart(2, '0')} min, up to ${Math.round(top * 3.6)} km/h${falls ? `, ${falls} ${falls === 1 ? 'fall' : 'falls'}` : ', no falls'}`);
    this.card.hidden = false;
  }

  update(ride: Ride, left: number | null): void {
    this.node.classList.toggle('touch', this.touch);
    setText(this.speed, `${Math.round(ride.speed * 3.6)}`);
    setText(this.more, `${this.name}${left !== null && this.card.hidden ? `, ${Math.max(0, Math.round(left / 10) * 10)} m to go` : ''}`);
    setText(this.help, this.touch ? 'Hold the left or right side to turn. Let go to speed up.' : '← → turn   ↑ go faster   ↓ brake   Space jump   R again   Esc stop');
    this.help.hidden = ride.time > HELP || !this.card.hidden;
  }
}
