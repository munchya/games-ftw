import { CHALLENGES } from '../data/challenges';
import { aimsOf } from '../sim/challenge';
import type { Resort } from '../sim/resort';
import { button, el, setText } from './dom';
import { icon } from './icons';
import { windowHead } from './window';

/** In a challenge: how much time is left, and what still has to be done. */
export class ChallengePanel {
  readonly chip: HTMLButtonElement;
  readonly node = el('section', 'money events');
  private readonly name = el('strong');
  private readonly state = el('span');
  private readonly bar = el('i');
  private readonly left = el('p');
  private readonly list = el('ul', 'wishes');
  private shown = '';

  constructor(
    private readonly resort: Resort,
    open: () => void,
    close: () => void,
  ) {
    this.chip = button('', open, 'goal event');
    const track = el('div', 'track');
    track.append(this.bar);
    this.chip.append(icon('star'), this.name, this.state, track);
    this.node.hidden = true;
    const { challenge } = resort;
    if (!challenge) return;
    const { name, hint, mountain } = CHALLENGES[challenge.id];
    this.node.append(windowHead(name, mountain, close), el('p', '', hint), this.list, this.left);
  }

  update(): void {
    const { challenge, business } = this.resort;
    this.chip.hidden = !challenge || challenge.stars !== null;
    if (!challenge) return;
    const { name, weeks, fast } = CHALLENGES[challenge.id];
    const aims = aimsOf(this.resort);
    const left = Math.max(0, weeks - business.weeks);
    setText(this.name, name);
    setText(this.state, `${aims.filter(a => a.ok).length} of ${aims.length} reached, ${left} ${left === 1 ? 'week' : 'weeks'} left`);
    this.bar.style.width = `${Math.min(100, (business.weeks / weeks) * 100)}%`;
    if (this.node.hidden) return;
    const key = JSON.stringify([aims, business.weeks]);
    if (key === this.shown) return;
    this.shown = key;
    this.list.replaceChildren(...aims.map(a => el('li', a.ok ? 'ok' : '', `${a.text} (now ${a.now})`)));
    setText(this.left, `All of it at the same time, before week ${weeks} is over. This is week ${business.weeks + 1}. ${business.weeks < fast[0] ? `Before week ${fast[0] + 1} it is worth three stars.` : business.weeks < fast[1] ? `Before week ${fast[1] + 1} it is worth two stars.` : 'It is still worth one star.'}`);
  }
}
