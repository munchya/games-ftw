import { type LevelName, LEVELS, MEDALS, RACES, START } from '../data/race';
import { type Best, clockText, type Placed, type Race } from '../sim/race';
import type { Tip } from '../sim/scout';
import type { Show, Trick } from '../sim/tricks';
import type { Input, Ride } from '../sim/ride';
import type { Push, Start } from '../sim/start';
import type { Dare } from '../sim/dares';
import type { Strider } from '../sim/stride';
import { RIDE } from '../data/ride';
import { STRIDE } from '../data/trail';
import { button, el, euros, setText } from './dom';
import { LessonCard } from './lesson';
import { MiniMap } from './minimap';
import { Strokes } from './strokes';

type Action = 'left' | 'right' | 'tuck' | 'brake' | 'jump';
/** On a cross-country trail these mean something else. */
const TRACKS: Record<string, -1 | 1> = { a: -1, d: 1 };
const KEYS: Record<string, Action> = {
  arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right', arrowup: 'tuck', w: 'tuck', arrowdown: 'brake', s: 'brake', ' ': 'jump',
};

/** Seconds the help stays, and how long fingers have to rest before the skier tucks. */
const HELP = 9;
const REST = 1.2;
/** Seconds that the difference to the best run stays, and the name of a trick. */
const SPLIT = 2.6;
const TOAST = 2.4;

const PRAISE: Record<Push, string> = { perfect: 'Perfect start!', good: 'Good push!', early: 'Too early', late: 'A bit late', steady: 'Tap in rhythm for more' };
/** The meter shows this many seconds. */
const METER = 0.8;

/** What happened in a race that is over. */
export interface Result {
  race: Race;
  best: Best | null;
  /** Whether this run is the new best. */
  record: boolean;
  table: Placed[];
  level: LevelName;
  /** Euros for a medal, and what else there is to say. */
  prize: number;
  news: string;
}

/** A button on the card at the end of a run. */
/** What a run through a snow park brought. `points` are what gold, silver and bronze need. */
export interface ParkResult {
  news: string;
  rank: number;
  prize: number;
  points: number[] | null;
  /** What else happened. */
  extra?: string;
}
/** The next better medal and its points. */
const nextMedal = (score: number, points: number[] | null): { name: string; points: number } | null => {
  const i = points?.findLastIndex(p => score < p) ?? -1;
  return points && i >= 0 ? { name: MEDALS[i], points: points[i] } : null;
};

export interface Choice {
  text: string;
  go(): void;
  main?: boolean;
}

/** What the clock of a race compares with: seconds at each gate, and whose they are. */
export interface Compare {
  gates: number[];
  whose: string;
}

/** 1st, 2nd, 3rd, 4th. */
export const place = (n: number): string => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
const gap = (seconds: number): string => `${seconds < 0 ? '−' : '+'}${Math.abs(seconds).toFixed(2)}`;

export interface RideActions {
  again(): void;
  /** Off the lift and to its top. */
  skip(): void;
  end(): void;
}

/** What the player sees and presses while skiing: small, so the mountain has the screen. */
export class RidePanel {
  readonly node = el('div', 'ride');
  private readonly held = new Set<Action>();
  /** Which half of the screen each finger or button holds. */
  private readonly fingers = new Map<number, Action>();
  /** Fingers that push off at the start. They don't steer until they come back. */
  private readonly pushers = new Set<number>();
  private readonly speed = el('strong');
  private readonly more = el('span');
  /** Fills while the edges bite, until they let go. */
  private readonly grip = el('div', 'ride-grip');
  /** On a cross-country trail the keys are legs. */
  private nordic = false;
  private readonly strokes = new Strokes();
  /** What is left in them, with a mark on each side that lights up when it is the turn of that leg. */
  private readonly energy = el('div', 'ride-energy');
  private readonly turns = { left: el('b'), right: el('b') };
  private readonly help = el('p', 'ride-help');
  /** What comes next on a slope. */
  readonly map = new MiniMap();
  /** On a trail this stays instead. */
  private readonly lesson = new LessonCard();
  /** What matters on a trail right now, and the small challenge of a calm lap. */
  private readonly cue = el('p', 'ride-cue');
  private readonly dare = el('p', 'ride-dare');
  private readonly rank = el('b', 'race-place');
  /** Changes of tracks and sprints that wait to be done, and keys for them that are still down. */
  private moves: (-1 | 1)[] = [];
  private dashed = false;
  private readonly down = new Set<string>();
  private readonly card = el('section', 'ride-card');
  private readonly result = el('p');
  private readonly pads = el('div', 'pads');
  private readonly head = el('h2');
  private readonly table = el('ol', 'race-table');
  private readonly tips = el('ul', 'ride-tips');
  private readonly choices = el('div', 'actions');
  private readonly trick = el('p', 'trick');
  private toast = 0;
  /** Names above the ghosts. */
  private readonly tags = new Map<string, HTMLElement>();
  /** In the air off a jump: keys that were pressed since then turn the skier. */
  private flying = false;
  private readonly fresh = new Set<Action>();
  /** Sitting on a lift, and what the line at the top says instead of the keys. */
  private aboard = false;
  /** Whether there is a card that nobody has seen yet. */
  private told = false;
  private readonly skip: HTMLButtonElement;
  private readonly clock = el('div', 'race-clock');
  private readonly watch = el('strong');
  private readonly gates = el('span');
  private readonly split = el('em');
  private readonly big = el('div', 'race-count');
  private readonly wrong = el('p', 'race-wrong');
  /** Shows when to push off again. */
  private readonly meter = el('div', 'push');
  private readonly fill = el('i');
  private readonly praise = el('strong');
  private readonly jumpPad: HTMLButtonElement;
  private readonly brakePad: HTMLButtonElement;
  private readonly sprintPad: HTMLButtonElement;
  private starting = false;
  private pushed = false;
  private touch = matchMedia('(pointer: coarse)').matches;
  private steered = 0;
  private jumped = false;
  /** Poles would help here, so on a touch screen the jump button climbs. */
  private rising = false;

  get title(): string {
    return this.name;
  }
  /** Whether keys are used, not fingers. */
  get hasKeys(): boolean {
    return this.held.has('tuck');
  }

  constructor(
    private name: string,
    private readonly actions: RideActions,
  ) {
    const meter = el('div', 'ride-speed');
    this.grip.append(el('i'));
    const left = el('div');
    left.append(el('i'));
    left.setAttribute('role', 'img');
    left.setAttribute('aria-label', 'Energy');
    this.energy.append(this.turns.left, left, this.turns.right);
    this.energy.hidden = true;
    meter.append(this.energy, this.grip, this.speed, el('small', '', 'km/h'), this.more);
    const stop = button('Stop skiing', actions.end, 'ride-stop');
    this.clock.append(this.watch, this.split, this.rank, this.gates);
    this.cue.setAttribute('aria-live', 'polite');
    this.cue.hidden = this.dare.hidden = this.rank.hidden = true;
    this.clock.hidden = this.big.hidden = this.wrong.hidden = true;
    this.big.setAttribute('aria-live', 'assertive');
    this.wrong.setAttribute('role', 'alert');
    this.card.append(this.head, this.result, this.table, this.tips, this.choices);
    this.trick.hidden = true;
    this.trick.setAttribute('role', 'status');
    this.skip = button('Skip to the top', () => this.actions.skip(), 'ride-skip');
    this.skip.hidden = true;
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
    [this.brakePad, this.jumpPad] = [...this.pads.children] as [HTMLButtonElement, HTMLButtonElement];
    this.sprintPad = button('Sprint', () => undefined);
    this.sprintPad.hidden = true;
    this.sprintPad.addEventListener('pointerdown', event => {
      event.preventDefault();
      if (this.starting) this.press('jump');
      else this.dashed = true;
    });
    for (const end of ['pointerup', 'pointercancel', 'pointerleave']) this.sprintPad.addEventListener(end, () => this.held.delete('jump'));
    this.pads.append(this.sprintPad);
    const zone = el('b');
    zone.style.left = `${((START.beat - START.soon) / METER) * 100}%`;
    zone.style.width = `${((START.soon + START.window) / METER) * 100}%`;
    const bar = el('div', 'push-bar');
    bar.append(zone, this.fill);
    this.meter.append(this.praise, bar);
    this.meter.hidden = true;
    this.node.append(this.map.node, meter, stop, this.meter, this.clock, this.help, this.lesson.node, this.big, this.wrong, this.trick, this.cue, this.dare, this.skip, this.pads, this.card);
  }

  private press(action: Action): void {
    if (this.nordic && !this.starting && (action === 'left' || action === 'right')) this.strokes.press(action);
    if (this.starting) {
      if ((action === 'jump' || action === 'tuck' || (this.nordic && action !== 'brake')) && !this.held.has(action)) this.pushed = true;
    } else if (action === 'jump' && !this.held.has('jump')) this.jumped = true;
    if (this.flying && !this.held.has(action)) this.fresh.add(action);
    this.held.add(action);
  }

  /** Returns whether the key means something here. */
  key(key: string, down: boolean): boolean {
    const small = key.toLowerCase();
    const track = TRACKS[small];
    if (this.nordic && (track || (small === ' ' && !this.starting))) {
      // Keys that repeat count once.
      if (down && !this.down.has(small)) {
        if (track) this.moves.push(track);
        else this.dashed = true;
      }
      if (down) this.down.add(small);
      else {
        this.down.delete(small);
        this.held.delete('jump');
      }
      return true;
    }
    const action = KEYS[small];
    if (action) {
      if (down) this.press(action);
      else {
        this.held.delete(action);
        if (action === 'left' || action === 'right') this.strokes.release(action);
      }
      return true;
    }
    if (!down) return false;
    if (small === 'escape') this.actions.end();
    else if (small === 'r') this.actions.again();
    else return false;
    return true;
  }

  /** Holding the left or right half of the picture steers. */
  pointer(id: number, side: 'left' | 'right' | null, touch: boolean, x = 0): void {
    if (touch) this.touch = true;
    if (!side) {
      this.strokes.lift(id);
      const was = this.fingers.get(id);
      if (was === 'left' || was === 'right') this.strokes.release(was);
      this.fingers.delete(id);
      this.pushers.delete(id);
    } else if (this.starting || this.pushers.has(id)) {
      if (!this.pushers.has(id)) this.pushed = true;
      this.pushers.add(id);
    } else {
      this.fingers.set(id, side);
      if (this.nordic && touch) this.strokes.touch(id, side, x);
      else if (this.nordic) this.strokes.press(side);
    }
  }

  /** A finger that moves may change tracks. */
  slide(id: number, x: number): void {
    this.strokes.move(id, x);
  }

  /** Changes of tracks and whether to sprint, since the last question. */
  takeMoves(): { tracks: (-1 | 1)[]; sprint: boolean } {
    const now = { tracks: [...this.moves.splice(0), ...this.strokes.takeSwipes()], sprint: this.dashed };
    this.dashed = false;
    return now;
  }

  /** When the window loses the keyboard, nothing stays pressed. */
  release(): void {
    this.down.clear();
    this.held.clear();
    this.strokes.clear();
    this.fingers.clear();
    this.pushers.clear();
  }

  /** Which leg pushed since the last question. */
  takeStroke(seconds: number): { left: boolean; right: boolean; ago?: number } {
    this.strokes.step(seconds);
    return this.strokes.take();
  }

  input(seconds: number): Input {
    if (this.nordic) return { steer: 0, tuck: this.held.has('tuck') || this.held.has('jump'), brake: this.held.has('brake'), jump: false };
    const sides = [...this.held, ...this.fingers.values()];
    const steer = (sides.includes('right') ? 1 : 0) - (sides.includes('left') ? 1 : 0);
    this.steered = steer || this.held.has('brake') ? 0 : this.steered + seconds;
    const jump = this.jumped;
    this.jumped = false;
    for (const action of this.fresh) if (!this.held.has(action)) this.fresh.delete(action);
    const climb = this.held.has('tuck') || (this.touch && this.rising && this.held.has('jump'));
    if (this.flying) return { steer, tuck: false, brake: false, jump: false, flip: this.fresh.has('tuck') ? 1 : this.fresh.has('brake') ? -1 : 0, grab: this.held.has('jump') };
    return { steer, tuck: this.held.has('tuck') || (this.touch && this.steered > REST), brake: this.held.has('brake'), jump: jump && !(this.touch && this.rising), climb };
  }

  /** Whether a key or a finger for pushing is held down. */
  get pushing(): boolean {
    return this.starting && (this.held.has('tuck') || this.held.has('jump') || this.pushers.size > 0);
  }

  /** Whether the player pushed since the last question. */
  takePush(): boolean {
    const { pushed } = this;
    this.pushed = false;
    return pushed;
  }

  /** The first seconds of a race: `wait` counts down to the signal, `how` is the push just made. */
  start(start: Start | null, wait: number, how: Push | null): void {
    this.starting = start !== null && !start.over;
    this.meter.hidden = !this.starting || !this.card.hidden;
    if (this.starting) setText(this.jumpPad, 'Push');
    if (!start || !this.starting) return;
    const key = this.touch ? 'Tap' : 'Press ↑';
    if (!start.left) {
      this.fill.style.width = '0';
      this.praise.className = '';
      this.meter.classList.toggle('now', wait <= 0);
      setText(this.praise, wait > 0 ? 'Get ready' : `${key} to push off!`);
      return;
    }
    this.fill.style.width = `${Math.min(1, start.since / METER) * 100}%`;
    this.meter.classList.toggle('now', start.ready);
    if (how) {
      setText(this.praise, PRAISE[how]);
      this.praise.className = how;
    } else if (start.since > START.beat && !this.pushing) {
      setText(this.praise, 'Push!');
      this.praise.className = 'good';
    }
  }

  /** The skier has changed to another slope. The ride goes on. */
  cross(name: string): void {
    this.name = name;
    this.card.hidden = this.clock.hidden = this.trick.hidden = this.skip.hidden = this.cue.hidden = true;
    this.card.classList.remove('aside');
    this.aboard = this.told = false;
  }
  /** Whether the card with the result covers the picture. */
  get showsCard(): boolean {
    return !this.card.hidden;
  }

  restart(name: string, nordic = false): void {
    this.name = name;
    this.map.restart();
    this.nordic = nordic;
    this.strokes.clear();
    this.moves = [];
    this.dashed = false;
    this.cue.hidden = this.dare.hidden = this.rank.hidden = true;
    this.sprintPad.hidden = !nordic;
    this.energy.hidden = !nordic;
    this.grip.hidden = nordic;
    this.lesson.node.hidden = !nordic;
    this.pushed = this.flying = this.aboard = this.told = false;
    this.fresh.clear();
    this.card.hidden = this.trick.hidden = this.skip.hidden = true;
    this.clock.hidden = this.big.hidden = this.wrong.hidden = true;
    this.card.classList.remove('aside');
    this.node.classList.remove('ceremony');
    this.untag();
  }

  /** Moves the card out of the way of the podium. */
  stepAside(): void {
    this.card.classList.add('aside');
  }

  /** To the ceremony: white for a moment while the picture changes, and then without speed and clock. */
  cut(): void {
    this.node.classList.add('ceremony');
    const veil = el('div', 'ride-cut');
    veil.addEventListener('animationend', () => veil.remove());
    this.node.prepend(veil);
  }

  /** The name of a ghost, at a spot on the screen, or null while it can't be seen. */
  tag(name: string, tint: number, at: { x: number; y: number } | null): void {
    let node = this.tags.get(name);
    if (!node) {
      node = el('span', 'ghost-tag', name);
      node.style.setProperty('--tint', `#${tint.toString(16).padStart(6, '0')}`);
      this.tags.set(name, node);
      this.node.prepend(node);
    }
    node.hidden = !at || !this.card.hidden;
    if (at) node.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px) translate(-50%, -100%)`;
  }

  /** On the way up. `left` is in meters. */
  riding(name: string, left: number, stopped: boolean, kmh: number, card = false): void {
    this.aboard = this.map.node.hidden = true;
    this.card.hidden = !card;
    this.trick.hidden = true;
    this.clock.hidden = this.big.hidden = this.wrong.hidden = this.meter.hidden = true;
    this.skip.hidden = false;
    this.node.classList.toggle('touch', this.touch);
    this.pads.hidden = true;
    setText(this.speed, `${Math.round(kmh)}`);
    setText(this.more, `${name}, ${Math.round(left / 10) * 10} m to the top`);
    setText(this.help, stopped ? 'The lift has stopped. You can skip to the top.' : this.touch ? 'Hold a side to look around.' : '← → look around   ↑ faster   Esc stop');
    this.help.hidden = false;
  }

  /** Takes all names off the picture. */
  untag(): void {
    for (const tag of this.tags.values()) tag.remove();
    this.tags.clear();
  }

  /** The card waits while there is a lift to ski to. */
  hold(): void {
    this.card.hidden = true;
    this.told = true;
  }
  /** What the card says can be read on the way up, or while the skier stands still. */
  reveal(aside = false): void {
    if (!this.told) return;
    this.told = false;
    this.card.classList.toggle('aside', aside);
    this.card.hidden = false;
  }
  /** A word on what happens by itself. */
  hint(text: string): void {
    this.cue.hidden = !text;
    setText(this.cue, text);
    this.cue.className = 'ride-cue good';
  }

  /** At the top of a lift: which way down? */
  ask(title: string, text: string, choices: Choice[]): void {
    setText(this.head, title);
    setText(this.result, text);
    this.table.hidden = this.tips.hidden = this.help.hidden = this.skip.hidden = true;
    this.offer(choices);
    this.card.hidden = false;
  }

  /** The buttons of the card. */
  offer(choices: Choice[]): void {
    this.choices.replaceChildren(...choices.map(c => button(c.text, () => c.go(), c.main ? 'main' : '')));
  }

  /** What the player noticed on the way down, with a way to fix it. `fix` returns the problem, or null once it is done. */
  notes(tips: readonly Tip[], fix: (tip: Tip) => string | null): void {
    this.tips.replaceChildren(...tips.map(tip => {
      const row = el('li', '', tip.text);
      if (tip.fix) {
        const words = { groom: 'Groom it now', cannons: 'Add snow cannons', wider: 'Make it wider' }[tip.fix];
        const go = button(`${words}, ${euros(tip.cost ?? 0)}`, () => {
          const problem = fix(tip);
          setText(go, problem ?? 'Done');
          go.disabled = problem === null;
        });
        row.append(go);
      }
      return row;
    }));
    this.tips.hidden = tips.length === 0;
  }

  /** A trick that was landed. */
  landed({ name, points, times, again, clean }: Trick & { times: number; again: boolean }): void {
    this.trick.replaceChildren(el('strong', '', name), el('span', '', `+${points}${times > 1 ? `, combo ×${times}` : ''}${clean ? ', perfect landing' : ''}${again ? ', seen before' : ''}`));
    this.trick.hidden = false;
    this.toast = TOAST;
  }

  /** Points and combo in a snow park. */
  showing(show: Show, seconds: number, points: number[] | null): void {
    this.toast -= seconds;
    if (this.toast <= 0) this.trick.hidden = true;
    this.clock.hidden = false;
    this.watch.classList.remove('void');
    this.split.classList.remove('behind');
    setText(this.watch, show.score.toLocaleString('en'));
    setText(this.split, show.combo > 1 ? `×${show.combo}` : '');
    const next = nextMedal(show.score, points);
    setText(this.gates, next ? `${next.name} at ${next.points.toLocaleString('en')}` : points ? 'Enough for gold' : 'Points');
  }

  /** The clock of a race: `wait` is how many seconds are left until it starts. */
  racing(race: Race, compare: Compare | null, best: Best | null, wait: number, level: LevelName, rank: { place: number; of: number } | null = null): void {
    const { course, next, missed, splits, time, done } = race;
    this.clock.hidden = false;
    setText(this.watch, clockText(time));
    this.watch.classList.toggle('void', missed !== null);
    this.rank.hidden = !rank || done;
    if (rank) setText(this.rank, `${place(rank.place)} of ${rank.of}`);
    const { laps } = course;
    const where = laps ? (laps > 1 ? `Lap ${race.lap} of ${laps}` : 'all out') : course.gates[next]?.finish ? 'Finish' : `Gate ${next + 1} of ${course.gates.length - 1}`;
    const k = splits.length - 1;
    // At every gate against a ghost; old records only know two places on the way.
    const last = race.passed.length - 1;
    const off = missed !== null || last < 0 ? null
      : compare?.gates[last] !== undefined ? race.passed[last] - compare.gates[last]
      : !done && best && k >= 0 && time - splits[k] < SPLIT ? splits[k] - best.splits[k] : null;
    setText(this.split, off === null ? '' : gap(off));
    this.split.classList.toggle('behind', (off ?? 0) > 0);
    setText(this.gates, done ? RACES[course.kind].name : `${LEVELS[level].name}, ${where.toLowerCase()}${off !== null && compare ? `, against ${compare.whose}` : ''}`);
    const text = wait > 0 ? `${Math.ceil(wait)}` : time < 0.6 && !done ? 'Go!' : '';
    this.big.hidden = !text;
    setText(this.big, text);
    this.wrong.hidden = missed === null || done;
    if (missed !== null) setText(this.wrong, `Gate ${missed} missed. This run doesn’t count.${this.touch ? '' : ' R starts again.'}`);
  }

  /** The end of a race. */
  raced({ race, best, record, table, level, prize, news }: Result, { top, falls }: Ride): void {
    const { missed, time, course } = race;
    const fell = falls ? `, ${falls} ${falls === 1 ? 'fall' : 'falls'}` : '';
    const rank = table.findIndex(p => p.you) + 1;
    if (missed !== null) {
      setText(this.head, 'Disqualified');
      const what = course.gates[missed - 1].finish ? 'You went around the finish' : `You missed gate ${missed}`;
      setText(this.result, `${what}, so ${clockText(time)} doesn’t count.${best ? ` Your best is still ${clockText(best.time)}.` : ''}`);
    } else {
      setText(this.head, rank > 0 && rank < 4 ? `${MEDALS[rank - 1]}! ${clockText(time)}` : `${LEVELS[level].name}: ${clockText(time)}`);
      setText(this.result, `${rank ? `${place(rank)} of ${table.length}. ` : ''}Up to ${Math.round(top * 3.6)} km/h${fell}.${record ? ' Your best run here!' : best ? ` ${gap(time - best.time)} to your best.` : ''}${prize ? ` Prize money for the resort: ${euros(prize)}.` : ''}${news ? ` ${news}` : ''}`);
    }
    this.tips.hidden = this.trick.hidden = true;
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
  finish({ time, top, falls }: Ride, show: Show | null, old: number, { news, rank, prize, points, extra = '' }: ParkResult): void {
    const next = show && nextMedal(show.score, points);
    setText(this.head, show ? `${rank ? `${MEDALS[rank - 1]}! ` : ''}${show.score.toLocaleString('en')} points` : `${this.name} done`);
    this.trick.hidden = true;
    this.table.hidden = true;
    const [minutes, seconds] = [Math.floor(time / 60), Math.floor(time % 60)];
    if (show) setText(this.result, `${show.tricks} ${show.tricks === 1 ? 'trick' : 'tricks'}${show.best ? `, the best one a ${show.best.name} for ${show.best.points.toLocaleString('en')}` : ''}.${show.score > old && show.score > 0 ? ' Your best run here!' : old ? ` Your best is ${old.toLocaleString('en')}.` : ''}${prize ? ` Prize money for the resort: ${euros(prize)}.` : ''}${next ? ` ${next.name} needs ${next.points.toLocaleString('en')}.` : ''}${news ? ` ${news}` : ''}`);
    else setText(this.result, `${minutes}:${`${seconds}`.padStart(2, '0')} min, up to ${Math.round(top * 3.6)} km/h${falls ? `, ${falls} ${falls === 1 ? 'fall' : 'falls'}` : ', no falls'}.${extra ? ` ${extra}` : ''}`);
    this.card.hidden = false;
  }

  update(ride: Ride, left: number | null, park = false, strider: Strider | null = null, seconds = 0): void {
    if (this.aboard) return;
    this.pads.hidden = false;
    const flying = ride.air && ride.stunt !== null;
    if (flying !== this.flying) this.fresh.clear();
    this.flying = flying;
    // It stays the button to climb for as long as it is held.
    this.rising = !strider && !flying && (ride.canClimb || (ride.climbing !== null && this.held.has('jump')));
    if (!this.starting) setText(this.jumpPad, strider ? 'Double pole' : flying ? 'Grab' : this.rising ? 'Climb' : 'Jump');
    if (strider) {
      this.breathe(strider);
      this.toast -= seconds;
      if (this.toast <= 0) this.trick.hidden = true;
    }
    setText(this.brakePad, flying ? 'Backflip' : 'Brake');
    this.node.classList.toggle('touch', this.touch);
    this.grip.classList.toggle('on', ride.cut > 0.3 || ride.strain > 0.05);
    this.grip.classList.toggle('slips', ride.slip > 0);
    this.grip.style.setProperty('--strain', ride.strain.toFixed(3));
    setText(this.speed, `${Math.round(ride.speed * 3.6)}`);
    setText(this.more, `${this.name}${left !== null && this.card.hidden ? `, ${Math.max(0, Math.round(left / 10) * 10)} m to go` : ''}`);
    setText(this.help, park && !this.starting ? (this.touch ? 'Off a jump: hold a side to spin, Backflip to flip, Grab for more points. Let go before you land.' : 'Off a jump: ← → spin   ↓ backflip   ↑ front flip   hold Space to grab. Let go before you land. On a rail, ← → slides sideways.') : this.starting ? (this.touch ? 'Tap at “Go!”, then each time the bar turns yellow.' : 'Press ↑ at “Go!” to push off, and again each time the bar turns yellow. Holding it works too, but is slower.') : this.touch ? 'Tap a side to slide around, hold it to carve. Let go before the bar is full, or you fall.' : '← → tap to slide, hold to carve, let go before the bar is full   ↑ go faster, or climb uphill   ↓ brake   Space jump   R again   Esc stop');
    this.help.hidden = strider !== null || (!this.starting && ride.time > (park ? HELP * 2 : HELP)) || !this.card.hidden;
    this.lesson.node.hidden = strider === null || !this.card.hidden;
    if (strider) this.lesson.show(strider, this.touch, this.starting);
  }

  /** What to press where it goes up and the speed is gone. `way` is the way to a lift close by, which they read, too. */
  climbing(ride: Ride, way: string): string {
    if (!ride.canClimb) return way;
    if (ride.climb > RIDE.climb.steepest - 0.08) return 'Too steep. Climb across the hill';
    if (ride.climbing) return way;
    return way ? `${way}. ${this.touch ? 'Hold Climb' : 'Hold ↑'} to go uphill` : this.touch ? 'Hold Climb to go uphill' : 'Hold ↑ to go uphill with your poles';
  }

  /** The most important thing on a trail right now. `news` is what just happened, if it still matters. */
  tell(strider: Strider, news: string, dare: Dare | null): void {
    const { bend, sprinting, drafting, sliding, flow } = strider;
    const [text, kind] = this.starting || !this.card.hidden ? ['', '']
      : bend ? [`${bend.side < 0 ? '←' : ''} ${sliding ? 'Too fast! Step' : 'Step'} ${bend.side < 0 ? 'left' : 'right'} ${bend.side > 0 ? '→' : ''}`.trim(), sliding ? 'bad' : 'act']
      : news ? [news, 'bad']
      : sprinting > 0 ? ['Sprint!', 'act']
      : drafting ? ['Out of the wind', 'good']
      : flow > 0.95 && strider.style === 'stride' ? ['In the flow', 'good'] : ['', ''];
    this.cue.hidden = !text;
    setText(this.cue, text);
    this.cue.className = `ride-cue ${kind}`;
    this.dare.hidden = !dare || !this.card.hidden;
    if (dare) setText(this.dare, `${dare.text}: ${Math.floor(dare.done)} of ${dare.goal}${dare.unit ? ` ${dare.unit}` : ''}`);
  }

  /** A challenge that was done. */
  dared(text: string): void {
    this.trick.replaceChildren(el('strong', '', 'Well done!'), el('span', '', text));
    this.trick.hidden = false;
    this.toast = TOAST;
  }

  /** The bar of energy, and whose turn it is. */
  private breathe({ energy, next, ready, style, flow, sprinting }: Strider): void {
    this.energy.style.setProperty('--flow', flow.toFixed(2));
    this.energy.classList.toggle('dash', sprinting > 0);
    this.energy.style.setProperty('--left', energy.toFixed(3));
    this.energy.classList.toggle('tired', energy < STRIDE.tired);
    const now = ready && !this.starting && style !== 'tuck';
    this.turns.left.classList.toggle('now', now && next < 0);
    this.turns.right.classList.toggle('now', now && next > 0);
  }
}
