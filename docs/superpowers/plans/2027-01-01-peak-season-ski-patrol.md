# Peak Season Ski Patrol Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ski patrollers ski all day, and the closest free pair helps after an accident while only that spot of the slope is closed.

**Architecture:** `sim/patrol.ts` holds the pairs and accidents, and `Resort` steps it. `view/patrol.ts` draws them, called from `SkierViews` so it works on the map and next to the player. Everyone skiing is moved to the open side by one shared function, `keepClear`.

**Tech Stack:** TypeScript, Three.js, Vitest

**Spec:** `docs/superpowers/specs/2027-01-01-peak-season-ski-patrol-design.md`

## Global Constraints

- One pair to start with, two more for each station. Red jackets, white cross.
- About 30 m of one side of the slope is closed; the slope stays open.
- No accidents on cross-country trails or during races. Avalanche work stays as it is.
- Old saves load. Accidents have their own dice.

## Review Focus

- A slope, lift or station is removed during a rescue: nobody stays stuck, the guest goes on.
- Saving and loading during a rescue: the guest is still hurt and gets help.
- Evening during a rescue: the night still begins, the mountain is empty.
- No way leads to the accident: the guest is not stuck forever.
- A narrow slope (36 m) still leaves room to pass.

### Task 1: Pairs and accidents (`data/patrol.ts`, `sim/patrol.ts`, `sim/resort.ts`, `data/crew.ts`, `data/guests.ts`; `tests/patrol.test.ts`)

**Produces:** `resort.patrol: Patrol` with `pairs: Pair[]`, `accidents: Accident[]`, `count`, `hurt(guest)`, `closuresOn(slopeId): Closure[]`, `clear(slopeId)`, `onCall(pair)`; `keepClear(closures, at, side, width): number`; `Guest.hurt?: 'waiting' | 'helped' | 'sled'`.

- [x] Tests: pairs are 1 + 2 per station and ski and ride without accidents; the closest pair comes from above, helps, takes the guest to the village, and the spot opens again; others keep running down the slope meanwhile; more pairs shorten the wait; `keepClear` leaves the closed side empty and keeps the order of people; the five points of Review Focus; no accident on trails or in a race
- [x] Run, fail; implement; run, pass; run the balance tests; commit

### Task 2: What is seen (`view/patrol.ts`, `view/skiers.ts`, `main.ts`)

**Consumes:** Task 1. **Produces:** `PatrolView.update(resort, lifts, size, close, taken)` and `PatrolView.drawn`.

- [x] Map and close up: patrollers with backpack and cross, crossed skis, the injured guest, the helper, the sled; guests pass on the open side; crossed skis are solid
- [x] Look at it in the browser from far, near and while skiing; commit

### Task 3: What is told (`ui/*`, `README.md`)

- [x] Click a patroller, sign over an accident, guest's state, building hint and number of pairs, README
- [x] Look at it in the browser; whole test suite and build; commit
