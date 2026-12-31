# Stars, Pantry and Recipes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give Midnight Kitchen lasting progress (27 stars, a pantry, two towers) and different games (a recipe after every fifth wave, two endless bosses).

**Architecture:** `Game` takes the pantry stock as an option and holds recipes itself; it stays free of storage and drawing. `ui/progress.ts` alone reads and writes stars and stock. New screens are small classes beside `Menu` and `Panel`.

**Tech Stack:** TypeScript, Three.js 0.188, Vite, Vitest. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-31-stars-and-recipes-design.md`

## Global Constraints

- `src/sim` and `src/data` use neither Three.js nor browser APIs.
- Stars and pantry cost: 27 each. Star 2 needs at least 15 bites.
- Storage key `games-ftw.midnight-kitchen.progress`. Damaged or blocked storage never breaks the game.
- Saves become version 2; version 1 loads with an empty stock, no recipes and the house rule broken.
- Nothing is published or pushed.

## Review Focus

- Win, close the tab at once: the stars are there next time (Task 2).
- Old best of 20 waves with 15+ bites, then an endless loss replaces it: both stars stay (Task 2).
- Tab closed while choosing a recipe: the same three are offered again (Task 4).
- A click meant for the counter as the recipe screen appears: picks nothing (Task 6).
- Stock taken back while a game is under way: that game keeps its towers and prices (Task 1).

### Task 1: Pantry, house rules and new towers in the rules

**Files:** create `src/data/pantry.ts`; modify `src/sim/{types,game}.ts`, `src/data/{towers,maps,names}.ts`; test `tests/pantry.test.ts`, `tests/new-towers.test.ts`.

**Produces:** `ItemId`, `Stock`, `PANTRY: Record<ItemId, { name; hint; costs: number[] }>`, `ITEM_IDS`, `EMPTY_STOCK`; `ShooterKind` (the four old towers) and `TowerKind = ShooterKind | 'mill' | 'coffee'`, `SHOOTERS`; `TowerLevel.pulse?: boolean`, `TowerLevel.boost?: number`; `Options.stock`; on `Game`: `stock`, `ruleKept`, `stars(): StarId[]`, `owns(kind)`, `statsOf(kind, level, x, y)`, `boostAt(x, y)`, `powerCost(kind)`, `powerWait(kind)`; event `{ type: 'ground'; at; radius; level }`.

- [ ] Failing tests: costs total 27; each item's effect at each level; locked towers refuse to build; the mill hits all in reach and none outside; two pots count once, a webbed pot not at all; each house rule breaks only by its own act; stars at 15 and 14 bites.
- [ ] Implement; coffee changes the reload rate, as Sugar Rush does, so animations stay right.
- [ ] Tests pass.

### Task 2: Progress in storage

**Files:** create `src/ui/progress.ts`; modify `src/ui/save.ts`; test `tests/progress.test.ts`, `tests/save.test.ts`.

**Produces:** `loadProgress(store): Progress` with `{ stars: Record<string, StarId[]>, stock }`; `starsOf(progress, slot)`, `earned(progress)`, `left(progress)`, `award(store, slot, stars): StarId[]` (the new ones), `buy(store, item): boolean`, `takeBack(store)`, `settle(store)` (writes stars from old bests).

- [ ] Failing tests: old bests give stars and survive a later endless best; award twice returns nothing new; buying beyond the stars left fails; stock worth more than the stars is dropped, stars kept; garbage and blocked storage; version 1 saves load.
- [ ] Implement; tests pass.

### Task 3: Balance of part 1

**Files:** modify `tests/bot.ts`, `tests/balance-*.test.ts`, numbers in `src/data`.

- [ ] Bot learns `stock`, `maxTowers`; old balance tests use `SHOOTERS`.
- [ ] Tests: mill alone does not win; every star reachable on all nine slots with nothing bought; hard with everything bought still costs cake. Tune until they pass.

### Task 4: Recipes and endless in the rules

**Files:** create `src/data/recipes.ts`; modify `src/sim/game.ts`, `src/data/{waves,enemies,rules}.ts`; test `tests/recipes.test.ts`, `tests/bosses.test.ts`.

**Produces:** `RecipeId`, `RECIPES: Record<RecipeId, { name; hint; most; tower?; power? }>`; on `Game`: `offer: RecipeId[] | null`, `recipes: RecipeId[]`, `count(id)`, `pick(id): boolean`; `Saved.recipes`, `Saved.offer`; bugs `queen`, `raccoon`; events `offered`, `picked`, `patch`, `split`.

- [ ] Failing tests: offers after 5, 10, 15, on going endless, and 25, never after 20 itself; countdown stands still; same offer after restore; limits and needs; one test per recipe effect; queen drops ants; raccoon ignores ice and eats ten; health grows 8% a wave after 20.
- [ ] Implement; burning is one mechanism, strongest burn counts.
- [ ] Tests pass.

### Task 5: Balance of part 2

- [ ] Bot picks a recipe (`recipe` in its style: a preferred one first, or none).
- [ ] Tests: old balance tests hold with recipes; whichever comes first still wins most games; picking gets further than ignoring; endless ends; stars reachable on all slots. Tune health growth of waves 6 to 20.

### Task 6: Screens

**Files:** create `src/ui/pantry.ts`, `src/ui/recipes.ts`; modify `src/ui/{menu,panel,status}.ts`, `src/main.ts`, `src/style.css`.

- [ ] Menu stars and Pantry button; pantry screen; end screen; house rule line; recipe choice (ignores clicks in its first 300 ms, keys 1 to 3) and badges; locked towers in the bar.

### Task 7: Looks and sounds

**Files:** modify `src/view/{towers,models,effects,world,portraits}.ts`, `src/ui/sound.ts`; test existing view tests with the new kinds.

- [ ] Three levels each for mill and pot, two bosses, pepper puff, burning butter, mark on towers with coffee.

### Task 8: Check and document

- [ ] Whole test suite and build pass. Play in a real browser at desktop and narrow sizes: menu, pantry, locked and bought towers, recipe choice, reload while choosing, win, endless.
- [ ] README describes stars, pantry, towers, recipes and bosses. Own review of the full diff.
