import { ITEM_IDS, type ItemId, PANTRY } from '../data/pantry';
import type { TowerKind } from '../sim/types';
import type { Portraits } from '../view/portraits';
import type { Store } from './best';
import { button, el } from './dom';
import { ALL_STARS, buy, earned, left, loadProgress, nextCost, takeBack } from './progress';

/** "3 stars", "1 star". */
export const starCount = (count: number) => `${count} ${count === 1 ? 'star' : 'stars'}`;

/** Where stars buy things that last. */
export class Pantry {
  private readonly node = el('section', 'menu pantry');
  private closed: () => void = () => {};

  constructor(
    root: HTMLElement,
    private readonly store: () => Store,
    private readonly portraits: Portraits,
  ) {
    this.node.setAttribute('aria-label', 'Pantry');
    this.node.hidden = true;
    root.append(this.node);
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && this.isOpen) this.close();
    });
  }

  get isOpen(): boolean {
    return !this.node.hidden;
  }

  open(closed: () => void): void {
    this.closed = closed;
    this.node.hidden = false;
    this.draw();
    this.node.querySelector<HTMLElement>('.primary')?.focus({ preventScroll: true });
  }

  private close(): void {
    this.node.hidden = true;
    this.closed();
  }

  private draw(): void {
    const progress = loadProgress(this.store);
    const spare = left(progress);
    const total = earned(progress);
    const items = ITEM_IDS.map(id => {
      const { name, hint, costs } = PANTRY[id];
      const cost = nextCost(progress, id);
      const have = progress.stock[id];
      const get = button('buy', () => this.act(id, () => buy(this.store, id)), cost === null ? 'Bought' : `★ ${cost}`);
      get.disabled = cost === null || cost > spare;
      get.dataset.item = id;
      get.setAttribute('aria-label', cost === null ? `${name}, bought` : `Buy ${name} for ${starCount(cost)}`);
      const level = el('span', 'level', ...costs.map((_, i) => el('i', i < have ? 'full' : '')));
      level.setAttribute('role', 'img');
      level.setAttribute('aria-label', `${have} of ${costs.length}`);
      return el('li', cost === null ? 'done' : '', this.picture(id), el('div', '', el('strong', '', name), el('span', '', hint), level), get);
    });
    const back = button('quiet', () => this.act(null, () => takeBack(this.store)), 'Take all stars back');
    back.disabled = spare === total;
    this.node.replaceChildren(
      el(
        'div',
        'menu-card',
        el('h1', '', 'Pantry'),
        el('p', 'stars-left', `★ ${spare} to spend`, el('span', 'hint', ` of ${total} earned, ${ALL_STARS} in all`)),
        el('ul', 'items', ...items),
        el('p', 'hint', 'What you buy is there from your next new game on. You can take your stars back at any time.'),
        el('div', 'menu-actions', button('primary', () => this.close(), 'Done'), back),
      ),
    );
  }

  private picture(id: ItemId): HTMLElement {
    if (id !== 'mill' && id !== 'coffee') return el('span', `icon ${id}`, { jar: '+', bulk: '%', kettle: '↻', resale: '⇄', early: '»' }[id]);
    const image = el('img', 'portrait');
    image.src = this.portraits[id satisfies TowerKind][0];
    image.alt = '';
    return image;
  }

  private act(id: ItemId | null, change: () => void): void {
    change();
    this.draw();
    const again = id && this.node.querySelector<HTMLButtonElement>(`[data-item='${id}']`);
    (again && !again.disabled ? again : this.node.querySelector<HTMLElement>('.primary'))?.focus({ preventScroll: true });
  }
}
