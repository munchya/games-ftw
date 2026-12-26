# Peak Season Stage 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** The business behind the resort, plus more realistic slopes, skiing and village (feedback on stage 1).

**Architecture:** `src/sim/business.ts` owns money, prices, loans and the weekly books. `Resort` calls it when things are
built and as guests spend. Buildings are placed freely on gentle ground. All amounts are in `src/data`.

**Spec:** `docs/superpowers/specs/2026-12-26-ski-resort-design.md`

## Decisions made while planning

- Movement runs 9 times real speed instead of 15, so skiing looks natural.
- A drawn skier stands for 6 people on the mountain at once. People stay about half a day, so a week sells 14 ski days
  for each of them. Income runs evenly over the week, so the books are easy to follow.
- A week lasts 35 seconds. Weeks run on from winter to winter; summer, snow and weather are stage 3, as are snow cannons,
  water, lift wear, parking, buses, trains and airports.
- Passes are sold at the lifts, so there is no ticket office building.
- Staff housing and power are hard limits: without them a new lift or building is refused, with the reason.
- Saving came forward from stage 4, because going back to the start of the season needs it anyway. Export stays in stage 4.
- Colored edges show from far away and while building; close up, marker poles and signs show the color.

## Review Focus

- Not enough money, staff or power: refused with the reason, and nothing is charged.
- Price set very high or very low: demand answers, never negative or endless.
- Removing a hotel or restaurant with guests in it: nobody is stuck, half the price comes back.
- Broken or old saved data: a new game starts, no crash.
- Below zero in each mode: help, rescue once, then closing and going back.

## Tasks

- [x] 1: `data/buildings.ts`, `data/money.ts`, `sim/business.ts`, with tests for books, loans, modes and closing
- [x] 2: buildings, needs (food, rental, lessons, grooming, patrol) and demand in `sim/resort.ts`; saving in `Resort.save` and `Resort.load`
- [x] 3: balance with simulated players: a sensible one grows in both modes, a reckless one closes in Mountain Boss
- [x] 4: slope, skier and village looks
- [x] 5: start screen, build menus with prices, money panel, saving in the browser
- [x] 6: browser checks with real clicks, speed, saved games, small window
