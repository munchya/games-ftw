# Midnight Kitchen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A polished 3D tower defense game in the browser: defend the last slice of cake through 20 waves with four upgradable kitchen towers.

**Architecture:** A pure simulation (`src/sim`) advances in fixed 1/60 s steps and emits events. A Three.js scene, an HTML side panel and sound read its state and events and never change rules. All balance numbers live in `src/data`.

**Tech Stack:** TypeScript, Vite, Vitest, Three.js 0.188 (`WebGLRenderer`), Web Audio.

**Spec:** `docs/superpowers/specs/2026-12-25-tower-defense-design.md`

## Global Constraints

- `src/sim` and `src/data` import nothing from `three` and use no browser APIs (no `window`, `document`, `localStorage`, `performance`).
- Node `^20.19.0 || >=22.12.0`. TypeScript `strict`. `three` is the only runtime dependency. No model, image or audio files.
- Distances are in tiles, times in seconds. The grid is 20 x 12; tile `(x, y)` has its center at `(x, y)`.
- 20 waves, 20 lives, sell refund 70% rounded down. A boss leak costs 5 lives, any other 1.
- World space: tile `(x, y)` is at `x = x, z = y`; `y` is up; the counter top is `y = 0`.
- Code uses role names (`arrow`, `normal`); players only see themed names from `src/data/names.ts`.
- No randomness in the simulation. Effects may use `Math.random`.
- Check current Vite, Vitest and Three.js docs before using their APIs.
- Commit after each task, on branch `tower-defense`.

## Review Focus

1. Tab hidden for minutes, then reopened: the game pauses; it does not fast-forward and kill the player. (Task 6)
2. Camera rotated or zoomed, window resized: a click still picks the tile under the pointer, and dragging the camera never selects or builds. (Task 6)
3. Browser storage blocked or holding garbage: the game still starts, with no best result. (Task 10)
4. Boss leaks with fewer than 5 lives left: lives show 0, never negative, and the game is lost, even on wave 20. (Task 3)
5. Rapid clicks on Build, Upgrade or Sell: never spends gold twice, overdraws, or refunds twice. (Task 2)

## Files

| File | Responsibility |
|---|---|
| `src/data/{map,towers,enemies,waves,names}.ts` | Balance numbers, path, themed names |
| `src/sim/types.ts`, `src/sim/path.ts` | Shared types; path geometry |
| `src/sim/game.ts` | `Game`: economy, waves, combat, outcome |
| `src/view/{scene,picking,models,world,effects}.ts` | Camera and kitchen, clicks to tiles, models, game state to 3D, effects |
| `src/ui/{loop,panel,sound,best}.ts` | Timing, controls, sound, saving |
| `src/main.ts`, `index.html`, `src/style.css` | Wiring and page |
| `tests/*.test.ts` | One file per module below |

---

### Task 1: Project, data and path

**Files:** Create `package.json`, `tsconfig.json`, `vite.config.ts` (`base: './'`), `.gitignore` (`node_modules`, `dist`), `index.html`, `src/data/*`, `src/sim/types.ts`, `src/sim/path.ts`. Test: `tests/path.test.ts`, `tests/data.test.ts`.

**Interfaces, produces:**

```ts
// types.ts
type TowerKind = 'arrow' | 'cannon' | 'frost' | 'sniper';
type EnemyKind = 'normal' | 'fast' | 'armored' | 'swarm' | 'boss';
interface Point { x: number; y: number }
interface TowerLevel { cost: number; damage: number; cooldown: number; range: number;
  splash?: number; slow?: { factor: number; duration: number }; ignoresArmor?: boolean }
interface EnemyStats { hp: number; speed: number; armor: number; bounty: number; leak: number }
interface SpawnGroup { kind: EnemyKind; count: number; interval: number; delay: number }
// data
const WAYPOINTS: Point[]; const COLS = 20; const ROWS = 12;
const TOWERS: Record<TowerKind, [TowerLevel, TowerLevel, TowerLevel]>;
const ENEMIES: Record<EnemyKind, EnemyStats>;
const WAVES: SpawnGroup[][]; function hpScale(wave: number): number; // 1.13 ** (wave - 1)
const TOWER_NAMES: Record<TowerKind, string>; const ENEMY_NAMES: Record<EnemyKind, string>;
// path.ts
const PATH_LENGTH: number;
function positionAt(distance: number): Point;
function isPathTile(x: number, y: number): boolean;
function isBuildable(x: number, y: number): boolean; // integer, on grid, not path
```

**Names:** Toothpick Launcher, Popcorn Popper, Ice Cube Tray, Chili Blowgun; Ant, Cockroach, Beetle, Fruit fly, Rat (in the order of the types above).

**Starting numbers** (Task 5 may tune them). Levels are base / upgrade 1 / upgrade 2.

| Tower | Cost | Damage | Cooldown | Range | Special |
|---|---|---|---|---|---|
| arrow | 50/40/80 | 8/14/24 | 0.5/0.45/0.4 | 2.5/2.75/3 | none |
| cannon | 100/80/150 | 20/34/60 | 1.5/1.4/1.3 | 2.25/2.5/2.75 | splash 1/1.1/1.25 |
| frost | 70/60/110 | 3/5/8 | 1/0.9/0.8 | 2.25/2.5/2.75 | slow factor 0.6/0.5/0.4 for 1.5/1.75/2 s |
| sniper | 120/100/180 | 50/90/160 | 2.2/2/1.8 | 5/5.5/6 | ignores armor |

| Enemy | HP | Speed | Armor | Bounty | Leak |
|---|---|---|---|---|---|
| normal | 40 | 1.5 | 0 | 6 | 1 |
| fast | 25 | 2.6 | 0 | 6 | 1 |
| armored | 90 | 1.1 | 6 | 12 | 1 |
| swarm | 14 | 1.9 | 0 | 2 | 1 |
| boss | 900 | 0.8 | 4 | 100 | 5 |

Waypoints: `(-1,2) (4,2) (4,8) (9,8) (9,3) (14,3) (14,9) (20,9)`.

Waves (N normal, F fast, A armored, S swarm, B boss). Intervals: N 0.9, F 0.6, A 1.4, S 0.25, B 1. Each group's `delay` is measured from wave start: 0 for the first group, then 4 s more per group.

1: 8N · 2: 12N · 3: 8N 6F · 4: 20S · 5: 10N 4A · 6: 14F · 7: 30S 6N · 8: 8A 8N · 9: 14F 20S · 10: 1B 10N · 11: 12A · 12: 20F 10N · 13: 50S · 14: 14A 10F · 15: 20N 30S · 16: 18A · 17: 30F 8A · 18: 70S 10A · 19: 20A 20F · 20: 2B 16A 20F

- [ ] **Step 1: Set up** scripts `dev: vite`, `build: tsc --noEmit && vite build`, `test: vitest run`; install `three`, and `vite`, `vitest`, `typescript`, `@types/three` as dev dependencies. `npm install` exits 0.
- [ ] **Step 2: Write failing tests**

```ts
expect(PATH_LENGTH).toBe(38);
expect(positionAt(0)).toEqual({ x: -1, y: 2 });
expect(positionAt(7)).toEqual({ x: 4, y: 4 });
expect(positionAt(99)).toEqual({ x: 20, y: 9 });
expect(isPathTile(4, 5)).toBe(true);
expect(isBuildable(4, 5)).toBe(false);
expect(isBuildable(0, 0)).toBe(true);
expect(isBuildable(20, 0)).toBe(false);
expect(isBuildable(0.5, 0)).toBe(false);
expect(WAVES).toHaveLength(20);
expect(WAVES.flatMap((w, i) => w.some(g => g.kind === 'boss') ? [i + 1] : [])).toEqual([10, 20]);
```

- [ ] **Step 3:** `npm test` fails on missing modules.
- [ ] **Step 4: Implement** the data files and path functions above.
- [ ] **Step 5:** `npm test` passes and `npm run build` exits 0. Commit `Add project, game data and path`.

### Task 2: Building, upgrading, selling

**Files:** Create `src/sim/game.ts`. Test: `tests/economy.test.ts`.

**Interfaces, produces:**

```ts
interface Tower { id: number; kind: TowerKind; x: number; y: number;
  level: 0 | 1 | 2; spent: number; cooldown: number }
class Game {
  gold: number;            // starts at 150
  lives: number;           // starts at 20
  readonly towers: Tower[];
  build(kind: TowerKind, x: number, y: number): Tower | null; // null = refused, nothing changes
  upgrade(id: number): boolean;
  upgradeCost(id: number): number | null;  // null at max level or unknown id
  sellValue(id: number): number;           // floor(spent * 0.7); 0 for unknown id
  sell(id: number): boolean;
}
```

- [ ] **Step 1: Write failing tests**
  - `build charges once`: arrow at (0,0) leaves 100 gold; a second build on (0,0) returns null and gold stays 100.
  - `refuses path, off-grid and unaffordable`: (4,5), (20,0), and a cannon with 99 gold each return null with gold unchanged.
  - `upgrades twice then stops`: with 1000 gold an arrow upgrades for 40, then 80; the third call returns false and `upgradeCost` is null.
  - `sells once`: an arrow upgraded once (spent 90) refunds 63 and frees the tile; a second `sell` returns false with gold unchanged.
- [ ] **Step 2:** `npm test` shows these failing.
- [ ] **Step 3: Implement** the interface.
- [ ] **Step 4:** `npm test` passes. Commit `Add tower economy`.

### Task 3: Waves, enemies, winning and losing

**Files:** Modify `src/sim/game.ts`. Test: `tests/waves.test.ts`.

**Interfaces, produces:**

```ts
interface Enemy { id: number; kind: EnemyKind; hp: number; maxHp: number;
  distance: number; slowFactor: number; slowLeft: number } // slowFactor 1 = not slowed
type Phase = 'ready' | 'countdown' | 'wave' | 'won' | 'lost';
type GameEvent =
  | { type: 'shot'; kind: TowerKind; from: Point; to: Point }
  | { type: 'hit' | 'killed'; at: Point; enemy: EnemyKind; amount: number } // damage, or bounty if killed
  | { type: 'leaked'; cost: number }
  | { type: 'waveStarted' | 'waveCleared'; wave: number }
  | { type: 'won' | 'lost' };
// added to Game
const STEP = 1 / 60;
readonly enemies: Enemy[]; phase: Phase;
wave: number;       // last started wave, 0 before the first
cleared: number;    // waves cleared
countdown: number;  // seconds until the next wave starts by itself
earlyBonus(): number;       // 2 * floor(countdown) in 'countdown', otherwise 0
startWave(): boolean;       // allowed in 'ready' and 'countdown'; pays earlyBonus
step(): void;               // advances STEP seconds; does nothing once won or lost
drainEvents(): GameEvent[]; // returns and clears
```

**Rules:** Wave 1 waits for the player. When every enemy of a wave has spawned and is gone, the phase becomes `countdown` at 15 s, or `won` after wave 20. Losing is checked before winning. `build`, `upgrade` and `sell` are refused once won or lost.

- [ ] **Step 1: Write failing tests**
  - `waits for the player`: 3600 steps in `ready` leave `wave` at 0.
  - `spawns the wave`: wave 1 yields 8 enemies in total, each with `maxHp` 40.
  - `leaks cost lives`: with no towers, wave 1 ends with 12 lives, phase `countdown`, `cleared` 1.
  - `early bonus`: calling at once in a new countdown pays 30 gold; letting it run out pays 0 and starts wave 2.
  - `cannot start during a wave`: returns false.
  - `boss leak clamps at zero`: with 3 lives, a boss leak gives lives 0 and phase `lost`, including when it is the last enemy of wave 20.
  - `survivable final leak wins`: with 6 lives, that same last boss leak gives lives 1 and phase `won`.
- [ ] **Step 2:** `npm test` shows these failing.
- [ ] **Step 3: Implement.** Tests may set public fields directly to reach late waves.
- [ ] **Step 4:** `npm test` passes. Commit `Add waves and outcomes`.

### Task 4: Combat

**Files:** Modify `src/sim/game.ts`. Test: `tests/combat.test.ts`.

**Rules:** A ready tower hits at once; projectiles are only visual. The target is the in-range enemy with the greatest `distance`, ties to the lowest id. Range and splash measure center to center, inclusive. Damage is `max(1, damage - armor)`, or full damage with `ignoresArmor`. Splash deals full damage to everyone in the radius around the target. A slow multiplies speed; a stronger or equal slow replaces the current one, a weaker one is ignored until it ends. A kill pays its bounty exactly once.

- [ ] **Step 1: Write failing tests**, one per rule, placing enemies directly in `game.enemies`:
  - `targets the leader` · `ignores enemies out of range`
  - `armor`: arrow does 2 to armored, frost does 1, sniper does 50.
  - `cannon splash`: enemies 0 and 1 tile from the target lose 20 hp, one at 1.5 tiles loses none.
  - `slow`: a frosted normal enemy moves 0.9 tiles in 1 s; a 0.6 slow does not replace an active 0.4.
  - `bounty once`: two towers firing in the step a normal enemy dies pay 6 gold in total.
  - `cooldown`: an arrow with a permanent target fires 2 shots in its first 0.75 s.
- [ ] **Step 2:** `npm test` shows these failing.
- [ ] **Step 3: Implement**, emitting `shot`, `hit` and `killed`.
- [ ] **Step 4:** `npm test` passes. Commit `Add combat`.

### Task 5: Balance

**Files:** Create `tests/bot.ts`, `tests/balance.test.ts`. Modify `src/data/*` only.

**Interfaces, produces:** `playBot(kinds: TowerKind[]): { cleared: number; lives: number; phase: Phase }`. The bot starts each wave when its countdown ends. When it can afford to, it builds the next kind in rotation on the free tile covering the most path tiles within base range (ties: lowest y, then x). From its 8th tower on, it upgrades the cheapest available upgrade first.

- [ ] **Step 1: Write the tests**
  - `doing nothing loses`: `playBot([])` is `lost` with `cleared` below 5.
  - `a mix wins`: `playBot(['arrow','cannon','frost','sniper'])` is `won` with 1 to 19 lives.
  - `no single tower is best`: for each kind alone, the result is worse than the mix (fewer cleared, or equal cleared and fewer lives).
- [ ] **Step 2: Tune** numbers in `src/data` until these pass, changing as little as possible. Update rule tests that quote a changed number. If they cannot all pass by tuning, stop and report it; do not weaken the tests.
- [ ] **Step 3:** `npm test` passes. Commit `Balance towers and waves`, listing the changed numbers.

### Task 6: The kitchen, camera and clicking

**Files:** Create `src/ui/loop.ts`, `src/view/scene.ts`, `src/view/picking.ts`, `src/main.ts`, `src/style.css`; modify `index.html`. Test: `tests/loop.test.ts`, `tests/picking.test.ts`.

**Interfaces, produces:**

```ts
class Loop { paused: boolean; speed: 1 | 2;
  constructor(step: () => void);
  frame(nowMs: number): void } // real time per frame capped at 0.25 s
function tileAt(ndcX: number, ndcY: number, camera: THREE.Camera): Point | null; // hits plane y = 0; null off the grid
function isClick(down: Point, up: Point): boolean; // screen pixels, moved 5 or less
interface Kitchen { scene: THREE.Scene; camera: THREE.PerspectiveCamera;
  setLives(lives: number): void; // shrinks the cake
  resetCamera(): void; resize(width: number, height: number): void; render(): void }
function createKitchen(canvas: HTMLCanvasElement): Kitchen; // throws if WebGL is unavailable
```

- [ ] **Step 1: Write failing tests**
  - `speed`: ten 100 ms frames run 60 steps at 1x and 120 at 2x (within 1); none while paused.
  - `long gap`: a 5-minute gap runs at most 15 steps at 1x.
  - `tileAt round trip`: from three camera positions, projecting tiles (0,0), (10,6) and (19,11) to the screen and back returns the same tile.
  - `tileAt misses`: a ray at the sky and a point at world (-3, 0, 0) return null.
  - `isClick`: a 3 px move is true, a 6 px move is false.
- [ ] **Step 2:** `npm test` shows these failing.
- [ ] **Step 3: Implement the logic.** Hiding the tab sets `paused`.
- [ ] **Step 4: Implement the kitchen:** a counter with faint tile lines, a glossy syrup trail along the path, the cake slice at the path's end, blue moonlight with shadows and a warm fridge glow. Plates and mugs stand only outside the grid, where they cannot hide play. `OrbitControls` rotates and zooms, without panning; it stays above the counter and between a close-up and the full map. Cap the pixel ratio at 2.
- [ ] **Step 5: Handle no WebGL:** show "This game needs 3D graphics (WebGL), which this browser has turned off." instead of a blank page.
- [ ] **Step 6: Check in the browser:** the whole path is readable from the starting camera, at 1280x720 and 1920x1080. `npm test` passes. Commit `Add 3D kitchen`.

### Task 7: Towers and bugs in 3D

**Files:** Create `src/view/models.ts`, `src/view/world.ts`; modify `src/main.ts`. Test: `tests/world.test.ts`.

**Interfaces, produces:**

```ts
function towerModel(kind: TowerKind, level: 0 | 1 | 2): THREE.Group; // faces +z, fits one tile
function enemyModel(kind: EnemyKind): THREE.Group;                   // faces +z
interface Selection { tile: Point | null; preview: TowerKind | null }
class World { constructor(scene: THREE.Scene);
  sync(game: Game, sel: Selection, timeSeconds: number): void }
```

- [ ] **Step 1: Write failing tests** (Three.js objects work without a browser)
  - `adds and removes`: after `sync` with 1 tower and 2 enemies the scene holds 3 models; after both enemies go, 1.
  - `rebuilds on upgrade`: an upgraded tower still has exactly one model.
  - `positions`: an enemy at distance 7 is at x 4, z 4.
- [ ] **Step 2:** `npm test` shows these failing.
- [ ] **Step 3: Implement.** Build models from basic shapes; share geometry and materials. Each kind has its own silhouette, and each upgrade visibly adds something. Towers turn to their last target; bugs face along the path with a small leg or wing motion that stops when paused. Health bars face the camera. Slowed bugs turn icy blue. The selected tile is highlighted, with a range ring for its tower or preview.
- [ ] **Step 4: Check in the browser:** place all four towers and all five enemies from the console; each is recognizable from the starting camera. With 70 fruit flies and 20 towers, it holds about 60 frames per second on this Mac.
- [ ] **Step 5:** `npm test` passes. Commit `Add tower and enemy models`.

### Task 8: Controls

**Files:** Create `src/ui/panel.ts`; modify `src/main.ts`, `src/style.css`, `index.html`.

**Interfaces, produces:** `class Panel { constructor(root: HTMLElement, game: Game, loop: Loop, sel: Selection, actions: { restart(): void; resetCamera(): void }); update(): void }`

- [ ] **Step 1: Implement** the panel, using real `<button>` elements:
  - Always shown: gold as `Crumbs`, lives as `Cake`, wave `n / 20`, Pause, 1x/2x, Reset camera, Restart, and Start wave with the early bonus (`Start wave (+30)`).
  - Free tile selected: four tower buttons with cost; hovering or focusing one previews its range; unaffordable ones are disabled.
  - Tower selected: name, level, damage and range, Upgrade with cost (or `Max level`), Sell with refund.
  - Clicking a path tile, clicking off the map or pressing Escape clears the selection. Space toggles pause.
  - Won or lost: an overlay with waves cleared, lives left and Play again.
- [ ] **Step 2: Check in the browser:** build, upgrade and sell each tower kind, including after rotating and zooming; drag the camera over free tiles; double-click each button; pause; 2x; lose a game and restart. Gold matches the prices every time and the console has no errors.
- [ ] **Step 3:** `npm test` and `npm run build` pass. Commit `Add controls`.

### Task 9: Effects and sound

**Files:** Create `src/view/effects.ts`, `src/ui/sound.ts`; modify `src/main.ts`, `src/ui/panel.ts`.

**Interfaces, produces:** `class Effects { constructor(scene: THREE.Scene, camera: THREE.Camera); add(events: GameEvent[]): void; update(dtSeconds: number): void }` and `class Sound { muted: boolean; unlock(): void; play(events: GameEvent[]): void }`

- [ ] **Step 1: Implement effects:** flying toothpicks, popcorn that bursts, ice shards and a chili dart; a burst of crumbs and a floating `+n` on kills; a red edge flash on a leak, and a short shake on a boss kill or boss leak. No shake when the system asks for reduced motion. At most 300 live particles.
- [ ] **Step 2: Implement sound** with Web Audio oscillators and noise: shots, kills, leaks, wave start, win, loss. `unlock()` runs on the first click; at most 6 sounds per frame. Add a Mute button to the panel.
- [ ] **Step 3: Check in the browser** at 2x on a swarm wave: motion stays smooth, sound is not harsh, Mute works, no console errors. Commit `Add effects and sound`.

### Task 10: Best result and finish

**Files:** Create `src/ui/best.ts`, `README.md`; modify `src/main.ts`, `src/ui/panel.ts`. Test: `tests/best.test.ts`.

**Interfaces, produces:**

```ts
interface Best { cleared: number; lives: number }
type Store = Pick<Storage, 'getItem' | 'setItem'>;
function loadBest(store: () => Store): Best | null; // key 'games-ftw.best'
function saveBest(store: () => Store, result: Best): boolean; // true if it is a new best
```

`store` is a function because reading `window.localStorage` can itself throw.

- [ ] **Step 1: Write failing tests**
  - `keeps the better result`: more waves cleared wins; equal waves, more lives wins; a worse or equal result returns false and changes nothing.
  - `survives bad storage`: a throwing `store`, a throwing `getItem`, `'{oops'` and `'{"cleared":"x"}'` all load as null; a throwing `setItem` does not throw out of `saveBest`.
- [ ] **Step 2:** `npm test` shows these failing.
- [ ] **Step 3: Implement**, save when a game ends, and show the best result in the panel and `New best!` on the end overlay.
- [ ] **Step 4: Write the README:** what the game is, how to play, the camera controls, `npm install`, `npm run dev`, `npm test`, `npm run build`.
- [ ] **Step 5: Final check:** `npm test` and `npm run build` pass; `npx vite preview` plays from wave 1 to an end screen, and the best result survives a reload. Commit `Save best result and add README`.
