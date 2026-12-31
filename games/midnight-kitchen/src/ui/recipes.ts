import { type RecipeId, RECIPES } from '../data/recipes';
import type { Game } from '../sim/game';
import { button, el } from './dom';
import { recipeArt } from './recipe-art';

/** Clicks this soon after the choice appears were meant for the counter. */
const SETTLE_MS = 400;

/** The choice between recipes, and the row of those picked. */
export class Recipes {
  readonly badges = el('ul', 'badges');
  readonly dialog = el('div', 'ending choice');
  /** What each part shows; they are rebuilt only when this changes. */
  private shownOffer: RecipeId[] | null = null;
  private shownPicked = '';
  private since = 0;

  constructor(private readonly game: () => Game) {
    this.dialog.hidden = true;
    this.dialog.setAttribute('role', 'dialog');
    this.dialog.setAttribute('aria-label', 'Pick a recipe');
    this.badges.setAttribute('aria-label', 'Recipes');
  }

  get isOpen(): boolean {
    return this.game().offer !== null;
  }

  /** Picks by its place, counted from 0. */
  pick(index: number): void {
    const recipe = this.game().offer?.[index];
    if (recipe && performance.now() - this.since > SETTLE_MS) this.game().pick(recipe);
  }

  update(): void {
    const { offer, recipes, wave } = this.game();
    if (offer !== this.shownOffer) {
      this.shownOffer = offer;
      this.dialog.hidden = offer === null;
      if (offer) {
        this.since = performance.now();
        this.dialog.replaceChildren(
          el('header', '', el('p', '', `Wave ${wave} cleared`), el('h1', '', 'What shall we cook?'), el('p', 'hint', 'Pick one. Each recipe can be picked only once in a game.')),
          el('div', 'offers', ...offer.map((id, i) => this.card(id, i))),
        );
      }
    }
    const picked = recipes.join();
    if (picked === this.shownPicked) return;
    this.shownPicked = picked;
    this.badges.replaceChildren(
      ...[...new Set(recipes)].map(id => {
        const count = this.game().count(id);
        const badge = el('li', '', recipeArt(id), RECIPES[id].name, ...(count > 1 ? [el('strong', '', ` ×${count}`)] : []));
        badge.title = RECIPES[id].hint;
        return badge;
      }),
    );
  }

  private card(id: RecipeId, index: number): HTMLElement {
    const { name, hint, tag } = RECIPES[id];
    const card = button(
      `recipe-card ${id}`,
      () => this.pick(index),
      el('span', 'tag', tag),
      recipeArt(id),
      el('strong', '', name),
      el('span', 'does', hint),
      el('kbd', '', String(index + 1)),
    );
    card.style.setProperty('--place', String(index));
    return card;
  }
}
