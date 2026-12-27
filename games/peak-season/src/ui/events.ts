import { EVENTS } from '../data/events';
import { inWeeks } from '../sim/events';
import type { Resort } from '../sim/resort';
import { button, el, euros, setText } from './dom';

/** The next event, in sight while there is one, and a window to prepare for it. */
export class EventPanel {
  readonly chip: HTMLButtonElement;
  readonly node = el('section', 'money events');
  private readonly name = el('strong');
  private readonly state = el('span');
  private readonly title = el('h2');
  private readonly hint = el('p');
  private readonly list = el('ul', 'wishes');
  private readonly pay = el('p');
  private readonly problem = el('p', 'warn');
  private readonly yes: HTMLButtonElement;
  private readonly no: HTMLButtonElement;
  private shown = '';

  constructor(
    private readonly resort: Resort,
    open: () => void,
    private readonly close: () => void,
  ) {
    this.chip = button('', open, 'goal event');
    this.chip.append(this.name, this.state);
    this.node.hidden = true;
    const shut = button('×', close, 'close');
    shut.setAttribute('aria-label', 'Close');
    this.yes = button('', () => setText(this.problem, resort.events.accept() ?? ''), 'main');
    this.no = button('No, thanks', () => {
      resort.events.decline();
      close();
    });
    const answers = el('div', 'actions');
    answers.append(this.yes, this.no);
    this.node.append(shut, this.title, this.hint, this.list, this.pay, this.problem, answers);
  }

  update(): void {
    const { events, business } = this.resort;
    const { next } = events;
    this.chip.hidden = !next;
    if (!next) {
      if (!this.node.hidden) this.close();
      return;
    }
    const { name, hint, fame } = EVENTS[next.kind];
    const wishes = events.wishes(next.kind).map((w, i) => ({ ...w, ok: next.ready?.[i] ?? w.ok }));
    const ready = wishes.filter(w => w.ok).length;
    const when = inWeeks(next, business.weeks);
    setText(this.name, next.ready ? `${name}: now!` : next.accepted ? `${name} ${when}` : `Invitation: ${name}`);
    setText(this.state, next.accepted ? `${ready} of ${wishes.length} things ready` : `It is ${when}. Do you want it?`);
    if (this.node.hidden) return;
    setText(this.title, name);
    setText(this.hint, `${hint} It is ${when}.`);
    const key = JSON.stringify(wishes);
    if (key !== this.shown) {
      this.shown = key;
      this.list.replaceChildren(...wishes.map(({ text, ok }) => el('li', ok ? 'ok' : '', `${ok ? '✓' : '○'} ${text}`)));
    }
    setText(this.pay, `${next.ready ? 'This was ready when it began.' : 'All of this has to be ready when that week begins.'} With everything ready you get ${euros(events.reward(next.kind))}, and more guests for ${fame} weeks.`);
    this.yes.hidden = this.no.hidden = next.accepted;
    this.problem.hidden = !this.problem.textContent || next.accepted;
    setText(this.yes, `Yes, for ${euros(events.cost(next.kind))}`);
  }
}
