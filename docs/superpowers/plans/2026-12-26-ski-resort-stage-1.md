# Peak Season Stage 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Kopaonik in 3D, where the player builds lifts and slopes and watches guests queue, ski and react. No money yet.

**Architecture:** A pure simulation in meters (`src/sim`, `src/data`) owns terrain, lifts, slopes, the network and guests.
`src/view` draws it at 100 m per unit; `src/ui` holds tools and popups. The view and UI only read the simulation or call
`Resort` methods.

**Tech Stack:** TypeScript, Vite, Vitest, Three.js 0.188. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-26-ski-resort-design.md`

## Global Constraints

- Slope colors by steepest sustained part (100 m): under 15% green, 25% blue, 40% red, 60% black, else not allowed.
- Ends join a lift or slope within 60 m. The village reaches 200 m, so the first lift is easy to connect.
- Up to 600 skiers, each standing for 6 guests. Same seed, same game.
- All numbers in `src/data`. No `three` or browser code in `src/sim` or `src/data`.
- Money, seasons, saving and the other mountains are later stages. No menu card is added until the game goes online,
  so this branch is not merged to `main` before that is decided.

## Review Focus

- A slope drawn uphill, off the map or with one point: refused with a reason, never a crash.
- Removing a lift or slope with guests on it: they carry on from the nearest place or leave; none are stuck.
- A lift with no way down: guests refuse it and it is marked, rather than stranding them at the top.
- Two clicks at the same spot while drawing: ignored.
- A tab left hidden: no fast-forward on return.

## Tasks

### Task 1: Shared pieces and terrain
**Files:** move `random.ts`, `loop.ts`, and `ClickTracker` (as `clicks.ts`) to `games/shared/`, with their tests; create
`tools/fetch-terrain.mjs`, `src/data/mountains.ts`, `src/sim/terrain.ts`, `tests/terrain.test.ts`
**Produces:** `new Terrain(heights: Float32Array, side: number, size: number)`; `.height(x, z)`, `.grade(x, z)`,
`.inside(p)`; `decodeHeights(ArrayBuffer): Float32Array`; `Point { x; z }` in meters from the north-west corner.
- [ ] Tests: exact at grid points, between them on the drawn triangles, clamped outside; Kopaonik spans 1000-2000 m
  and its village is gentler than 16%.

### Task 2: Lifts and slopes
**Files:** `src/data/lifts.ts`, `src/data/slopes.ts`, `src/sim/lift.ts`, `src/sim/slope.ts`, tests
**Produces:** `planLift(terrain, type, a, b): LiftPlan` (turns the ends so the lower is the bottom; `problem: string | null`),
`cableTowers(...)`, `planSlope(terrain, points): SlopePlan` (`path`, `length`, `drop`, `steepest`, `color`, `problem`)
- [ ] Tests: ends swap; too short, long, steep; cable clears the ground by 6 m; colors at each limit; uphill, single
  point, off map and too steep refused; repeated points ignored.

### Task 3: Network
**Files:** `src/sim/network.ts`, `tests/network.test.ts`
**Produces:** `buildNetwork(village, lifts, slopes): Network` with places (points merged within 60 m), edges (`ride`,
`down`, `ski`), `usable(level): Set<edge>` and `wayHome(place, level)`; a list of plain-language problems per lift and slope.
- [ ] Tests: lift and slope back make a loop; no way down is reported and unused; a slope ending on another continues
  down it; a black slope is not usable by beginners.

### Task 4: Guests
**Files:** `src/data/guests.ts`, `src/sim/resort.ts`, `tests/resort.test.ts`
**Produces:** `Resort(terrain, village, seed)`: `addLift`, `addSlope`, `remove(id)`, `step()`, `lifts`, `slopes`, `guests`,
`rating`, `complaints`.
- [ ] Tests: nobody comes without a loop; guests ride, ski and go home; queues never exceed lift capacity per hour;
  removal strands nobody; same seed repeats; variety and short queues raise the rating; never above 600.

### Task 5: Drawing the mountain
**Files:** `index.html`, `src/style.css`, `src/view/{scene,mountain,lifts,slopes,skiers,village}.ts`
- [ ] Terrain with rock, snow and forest; toy village; lifts with moving chairs; slopes that follow the ground; skiers.
- [ ] Check in the browser: looks right from far and near, 50+ frames a second with 600 skiers.

### Task 6: Tools and popups
**Files:** `src/ui/{hud,tools,popup}.ts`, `src/main.ts`
- [ ] Lift tool (two clicks), slope tool (clicks, colored preview, snapping, undo, finish), steepness view, popups with
  live numbers and Remove, guest thoughts, a three-step starter guide, pause and speeds.
- [ ] Check in the browser by building a resort with real clicks.
