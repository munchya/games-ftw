import type { Input, Ride } from '../sim/ride';
import { button, el, setText } from './dom';

type Action = 'left' | 'right' | 'tuck' | 'brake' | 'jump';
const KEYS: Record<string, Action> = {
  arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right', arrowup: 'tuck', w: 'tuck', arrowdown: 'brake', s: 'brake', ' ': 'jump',
};

/** Seconds the help stays, and how long fingers have to rest before the skier tucks. */
const HELP = 9;
const REST = 1.2;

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
    const title = el('h2', '', `${name} done`);
    const row = el('div', 'actions');
    row.append(button('Again from the top', actions.again, 'main'), button('Back to the resort', actions.end));
    this.card.append(title, this.result, row);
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
    this.node.append(meter, stop, this.help, this.pads, this.card);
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

  /** The bottom of the slope. The ride can simply go on. */
  finish({ time, top, falls }: Ride): void {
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
