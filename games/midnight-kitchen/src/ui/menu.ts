import { DIFFICULTY_IDS } from '../data/difficulty';
import { COLS, MAP_IDS, MAPS, ROWS } from '../data/maps';
import { DIFFICULTY_HINTS, DIFFICULTY_NAMES, houseRule } from '../data/names';
import { WAVES } from '../data/waves';
import type { Game, Saved } from '../sim/game';
import { ROUTE_NAMES, trackOf } from '../sim/path';
import type { Difficulty, MapId } from '../sim/types';
import { STAR_IDS } from '../data/stars';
import { type Best, loadBest, type Slot, type Store } from './best';
import { button, el } from './dom';
import { ALL_STARS, earned, left, loadProgress, starsOf } from './progress';
import { loadGame } from './save';

export function bestText(best: Best | null): string {
  if (!best) return 'Best: none yet';
  if (best.cleared > WAVES.length) return `Best: ${best.cleared} waves, endless`;
  return `Best: ${best.cleared} of ${WAVES.length} waves, ${best.lives} cake left`;
}

/** Three stars, filled as far as earned. */
function starRow(have: number): HTMLElement {
  const row = el('span', 'stars', ...STAR_IDS.map((_, i) => el('i', i < have ? 'full' : '', '★')));
  row.setAttribute('role', 'img');
  row.setAttribute('aria-label', `${have} of ${STAR_IDS.length} stars`);
  return row;
}

function svg(tag: string, attributes: Record<string, string | number>): SVGElement {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  return node;
}

/** The map from above, as a small drawing. */
function drawing(id: MapId): SVGElement {
  const { routes, map } = trackOf(id);
  const picture = svg('svg', { viewBox: `-1 -1 ${COLS + 4} ${ROWS + 1}`, 'aria-hidden': 'true' });
  for (const { zone, from, to } of map.zones) {
    picture.append(svg('rect', { class: `on-${zone}`, x: from.x - 0.5, y: from.y - 0.5, width: to.x - from.x + 1, height: to.y - from.y + 1, rx: 0.3 }));
  }
  for (const route of ROUTE_NAMES) picture.append(svg('polyline', { points: routes[route].map(p => `${p.x},${p.y}`).join(' ') }));
  picture.append(svg('circle', { cx: map.cake.x, cy: map.cake.y, r: 1.2 }));
  return picture;
}

/** The first screen: carry on, or choose a map and a difficulty. The chosen map shows behind it. */
export class Menu {
  private readonly node = el('section', 'menu');
  private live: Game | null = null;
  map: MapId = 'kitchen';
  private difficulty: Difficulty = 'normal';

  constructor(
    root: HTMLElement,
    private readonly store: () => Store,
    private readonly actions: {
      play(slot: Slot): void;
      carryOn(saved: Saved): void;
      back(): void;
      pantry(): void;
    },
  ) {
    this.node.setAttribute('aria-label', 'Menu');
    this.node.hidden = true;
    root.append(this.node);
  }

  get isOpen(): boolean {
    return !this.node.hidden;
  }

  /** `live` is a game to go back to, if there is one. */
  open(live: Game | null): void {
    this.live = live;
    const last = live ? { map: live.track.id, difficulty: live.difficulty } : loadGame(this.store);
    if (last) ({ map: this.map, difficulty: this.difficulty } = last);
    this.node.hidden = false;
    this.draw();
    this.node.querySelector<HTMLElement>('.primary')?.focus({ preventScroll: true });
  }

  /** After something else changed what it shows. */
  refresh(): void {
    this.draw();
    this.node.querySelector<HTMLElement>('.pantry-button')?.focus({ preventScroll: true });
  }

  close(): void {
    this.node.hidden = true;
  }

  private draw(): void {
    const progress = loadProgress(this.store);
    const spare = left(progress);
    const maps = MAP_IDS.map(id => {
      const card = button(
        'map-card',
        () => this.choose({ map: id }, `[data-map='${id}']`),
        drawing(id),
        el('strong', '', MAPS[id].name, starRow(starsOf(progress, { map: id, difficulty: this.difficulty }).length)),
        el('span', '', MAPS[id].about),
        el('span', 'rule', houseRule(MAPS[id])),
        el('span', 'record', bestText(loadBest(this.store, { map: id, difficulty: this.difficulty }))),
      );
      card.dataset.map = id;
      card.setAttribute('aria-pressed', String(id === this.map));
      return card;
    });
    const levels = DIFFICULTY_IDS.map(id => {
      const level = button('', () => this.choose({ difficulty: id }, `[data-level='${id}']`), DIFFICULTY_NAMES[id]);
      level.dataset.level = id;
      level.setAttribute('aria-pressed', String(id === this.difficulty));
      return level;
    });
    const saved = this.live ? null : loadGame(this.store);
    const start = button(saved || this.live ? '' : 'primary', () => this.actions.play({ map: this.map, difficulty: this.difficulty }), 'New game');
    const first = this.live
      ? [button('primary', () => this.actions.back(), `Back to wave ${Math.max(1, this.live.wave)}`)]
      : saved
        ? [button('primary', () => this.actions.carryOn(saved), `Continue: ${MAPS[saved.map].name}, wave ${saved.cleared + 1}`)]
        : [];
    const note = this.live ? 'A new game ends the one you are in.' : saved ? 'A new game replaces the saved one once you clear a wave.' : 'Your game is saved in this browser after every wave.';
    this.node.replaceChildren(
      el(
        'div',
        'menu-card',
        el('h1', '', 'Midnight Kitchen'),
        el('p', '', 'Bugs are after the cake. Place towers and keep them away.'),
        el('p', 'stars-left', `★ ${earned(progress)} of ${ALL_STARS}`),
        el('div', 'maps', ...maps),
        el('div', 'levels', ...levels),
        el('p', 'hint', DIFFICULTY_HINTS[this.difficulty]),
        el('div', 'menu-actions', ...first, start, button('pantry-button', () => this.actions.pantry(), spare > 0 ? `Pantry, ★ ${spare} to spend` : 'Pantry')),
        el('p', 'hint', note),
      ),
    );
  }

  private choose(choice: Partial<Slot>, refocus: string): void {
    Object.assign(this, choice);
    this.draw();
    this.node.querySelector<HTMLElement>(refocus)?.focus({ preventScroll: true });
  }
}
