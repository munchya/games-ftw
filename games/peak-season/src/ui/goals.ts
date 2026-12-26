import { type Goal, GOALS } from '../sim/goals';
import type { Resort } from '../sim/resort';
import { button, el, euros, setText } from './dom';

function progress(goal: Goal, resort: Resort): string {
  const have = Math.min(goal.want, goal.have(resort));
  if (goal.unit === 'euros') return `${euros(have)} of ${euros(goal.want)}`;
  const write = (n: number) => (goal.unit ? n.toFixed(1) : Math.floor(n).toLocaleString('en'));
  return `${write(have)} of ${write(goal.want)}`;
}

/** The next goal, always in sight, and a window with all of them. */
export class Goals {
  readonly chip: HTMLButtonElement;
  readonly node = el('section', 'money goals');
  private readonly name = el('strong');
  private readonly state = el('span');
  private readonly rows: { goal: Goal; row: HTMLElement; text: HTMLElement; bar: HTMLElement }[] = [];

  constructor(
    private readonly resort: Resort,
    open: () => void,
    close: () => void,
  ) {
    this.chip = button('', open, 'goal');
    this.chip.append(this.name, this.state);
    this.node.hidden = true;
    const shut = button('×', close, 'close');
    shut.setAttribute('aria-label', 'Close');
    this.node.append(shut, el('h2', '', 'Goals'));
    for (const goal of GOALS) {
      const row = el('div', 'gauge');
      const text = el('span');
      const bar = el('i');
      const track = el('div', 'track');
      track.append(bar);
      row.append(el('strong', '', goal.name), text, track, el('small', '', `Reward ${euros(goal.reward)}`));
      this.rows.push({ goal, row, text, bar });
      this.node.append(row);
    }
  }

  update(): void {
    const { resort } = this;
    const next = GOALS.find(g => !resort.goals.has(g.id));
    setText(this.name, next ? `Goal: ${next.name}` : 'All goals reached!');
    setText(this.state, next ? `${progress(next, resort)}, reward ${euros(next.reward)}` : 'What a resort.');
    if (this.node.hidden) return;
    for (const { goal, row, text, bar } of this.rows) {
      const done = resort.goals.has(goal.id);
      row.classList.toggle('reached', done);
      setText(text, done ? '✓ Reached' : progress(goal, resort));
      bar.style.width = `${done ? 100 : Math.min(100, (goal.have(resort) / goal.want) * 100)}%`;
    }
  }
}
