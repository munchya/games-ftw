import { BUILDINGS } from '../data/buildings';
import { CROWD } from '../data/guests';
import { ALL_GROUPS, type GroupId, GROUPS } from '../data/groups';
import type { Resort } from '../sim/resort';
import { button, el, setText } from './dom';
import { icon } from './icons';
import { type Pic, photo } from './pics';
import { windowHead } from './window';

export const GROUP_PICS: Record<GroupId, Pic> = { weekend: 'skier', family: 'familyHotel', sport: 'racer', luxury: 'luxuryHotel', star: 'chalets', nordic: 'nordic' };

interface Card {
  id: GroupId;
  node: HTMLElement;
  state: HTMLElement;
  needs: HTMLElement;
  brings: HTMLElement;
  shown: string;
}

/** Who comes to the resort and what they need: always in sight, and a window with a card for each group. */
export class GroupPanel {
  readonly chip: HTMLButtonElement;
  readonly node = el('section', 'money groups');
  private readonly name = el('strong');
  private readonly state = el('span');
  private readonly bar = el('i');
  private readonly cards: Card[];

  constructor(
    private readonly resort: Resort,
    open: () => void,
    close: () => void,
  ) {
    this.chip = button('', open, 'goal');
    const track = el('div', 'track');
    track.append(this.bar);
    this.chip.append(icon('people'), this.name, this.state, track);
    this.node.hidden = true;
    this.node.append(windowHead('Guests', 'skier', close), el('p', '', 'Give one group all it needs, and the next one comes.'));
    this.cards = ALL_GROUPS.map(id => {
      const { name, hint } = GROUPS[id];
      const node = el('article', 'group');
      const state = el('span');
      const needs = el('ul', 'wishes');
      const brings = el('small');
      node.append(photo(GROUP_PICS[id]), el('strong', '', name), state, el('p', '', hint), needs, brings);
      this.node.append(node);
      return { id, node, state, needs, brings, shown: '' };
    });
  }

  /** The window opens at the group that has just come. */
  reveal(): void {
    const { here } = this.resort.groups;
    this.cards.find(c => c.id === here[here.length - 1])?.node.scrollIntoView({ block: 'nearest' });
  }

  update(): void {
    const { groups, crowd } = this.resort;
    const waiting = groups.here.map(id => ({ id, needs: groups.needs(id) })).find(g => g.needs.some(n => !n.ok));
    if (waiting) {
      const { id, needs } = waiting;
      const met = needs.filter(n => n.ok).length;
      setText(this.name, `${GROUPS[id].name}: ${met} of ${needs.length} needs`);
      setText(this.state, `Missing: ${needs.find(n => !n.ok)!.text}`);
      this.bar.style.width = `${(met / needs.length) * 100}%`;
    } else {
      const { next, wait } = groups;
      setText(this.name, 'Everyone has all they need');
      setText(this.state, next && wait > 0 ? `${GROUPS[next].name} will hear about it in ${wait} ${wait === 1 ? 'week' : 'weeks'}` : 'What a resort.');
      this.bar.style.width = '100%';
    }
    if (this.node.hidden) return;
    const now = this.resort.groupsNow;
    for (const card of this.cards) {
      const come = groups.has(card.id);
      const needs = groups.needs(card.id);
      const met = needs.filter(n => n.ok).length;
      const key = `${come}|${needs.map(n => `${n.text}${n.ok}`).join()}`;
      card.node.classList.toggle('away', !come);
      setText(card.state, come ? `${((now.get(card.id) ?? 0) * CROWD.each).toLocaleString('en')} here now, ${met} of ${needs.length} needs` : card.id === 'nordic' ? 'They come as soon as there is a trail.' : crowd > 0 ? 'Not here yet' : 'Later');
      if (key === card.shown) continue;
      card.shown = key;
      const { brings } = GROUPS[card.id];
      card.brings.hidden = brings.length === 0;
      setText(card.brings, `${come ? 'You can build now' : 'You can build then'}: ${brings.map(t => BUILDINGS[t].name.toLowerCase()).join(', ')}`);
      card.needs.replaceChildren(...needs.map(n => el('li', n.ok ? 'ok' : '', n.text)));
    }
  }
}
